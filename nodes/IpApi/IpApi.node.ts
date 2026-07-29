import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { DEFAULT_FIELDS, FIELD_OPTIONS, LANG_OPTIONS } from './fields';

const FREE_BASE = 'http://ip-api.com';
const PRO_BASE = 'https://pro.ip-api.com';
const BATCH_MAX = 100;

interface CacheEntry {
	expiresAt: number;
	data: IDataObject;
}

/**
 * IP-API - IP geolocation and enrichment through ip-api.com.
 *
 * Programmatic rather than declarative, because `routing` cannot express the
 * three things that make the node worth having:
 *   1. bulk: collect the IPs of every item and send them 100 at a time in a
 *      single request (`POST /batch`) instead of one request per item;
 *   2. rate limit: read the `X-Rl` and `X-Ttl` headers and wait rather than take
 *      a 429, and the one hour ban that follows repeated abuse;
 *   3. per-IP cache with a TTL, which saves most of the lookups on security
 *      alerts, where the same attacking address repeats constantly.
 */
export class IpApi implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'IP-API',
		name: 'ipApi',
		icon: 'file:ipApi.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description: 'Look up IP geolocation and enrichment data with ip-api.com',
		defaults: { name: 'IP-API' },
		inputs: ['main'],
		outputs: ['main'],
		usableAsTool: true,
		credentials: [{ name: 'ipApiApi', required: false }],
		properties: [
			{
				displayName:
					'Without credentials the node uses the free ip-api.com endpoint over plain HTTP (45 lookups per minute, 15 per minute in bulk, no commercial use under their terms). Add an API key to use the pro endpoint over HTTPS with no limit.',
				name: 'tierNotice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				default: 'lookup',
				options: [
					{
						name: 'Look Up Many (Bulk)',
						value: 'batch',
						action: 'Look up many addresses in bulk',
						description:
							'Take the IP from every input item and look up to 100 up per request. This is the efficient option to enrich many alerts.',
					},
					{
						name: 'Look Up Client DNS',
						value: 'dns',
						action: 'Look up the client DNS',
						description: 'Return the DNS server that resolved the query and its geolocation',
					},
					{
						name: 'Look Up IP',
						value: 'lookup',
						action: 'Look up an IP',
						description: 'Geolocate an IP address or a domain name',
					},
					{
						name: 'Look Up Own IP',
						value: 'mine',
						action: 'Look up own IP',
						description: 'Geolocate the public IP this n8n instance goes out with',
					},
				],
			},

			{
				displayName: 'IP or Domain',
				name: 'query',
				type: 'string',
				default: '',
				required: true,
				placeholder: '8.8.8.8',
				displayOptions: { show: { operation: ['lookup'] } },
				description: 'IP address (v4 or v6) or domain name to geolocate',
			},
			{
				displayName: 'Field With the IP',
				name: 'ipField',
				type: 'string',
				default: 'ip',
				required: true,
				placeholder: 'data.srcip',
				displayOptions: { show: { operation: ['batch'] } },
				description:
					'Name of the field in each item holding the IP. Dot notation works for nested fields, for example data.srcip in a Wazuh alert.',
			},

			{
				displayName: 'Fields',
				name: 'fields',
				type: 'multiOptions',
				default: [...DEFAULT_FIELDS],
				options: FIELD_OPTIONS,
				displayOptions: { show: { operation: ['lookup', 'batch', 'mine'] } },
				description:
					'Which data to request. Fewer fields means a lighter response. Reverse DNS makes the lookup noticeably slower.',
			},
			{
				displayName: 'Language',
				name: 'lang',
				type: 'options',
				default: 'en',
				options: LANG_OPTIONS,
				displayOptions: { show: { operation: ['lookup', 'batch', 'mine'] } },
				description:
					'Language for city, region and country. Keep it in English if the result is later matched against country lists.',
			},

			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Wait When Rate Limited',
						name: 'waitOnRateLimit',
						type: 'boolean',
						default: true,
						description:
							'Whether to wait the seconds reported by the X-Ttl header once the minute quota is used up. Disabled, going over returns a 429 error and repeated abuse leads to a one hour ban.',
					},
					{
						displayName: 'Batch Size',
						name: 'batchSize',
						type: 'number',
						default: BATCH_MAX,
						typeOptions: { minValue: 1, maxValue: BATCH_MAX },
						description: 'How many addresses to send per request in a bulk lookup. The ip-api.com maximum is 100.',
					},
					{
						displayName: 'Cache TTL (Seconds)',
						name: 'cacheTtl',
						type: 'number',
						default: 3600,
						typeOptions: { minValue: 0 },
						description:
							'How long an already resolved IP is reused within this workflow. Set to 0 to disable the cache.',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const operation = this.getNodeParameter('operation', 0) as string;
		const options = this.getNodeParameter('options', 0, {}) as IDataObject;
		const waitOnRateLimit = (options.waitOnRateLimit ?? true) as boolean;
		const cacheTtl = (options.cacheTtl ?? 3600) as number;
		const batchSize = Math.min((options.batchSize ?? BATCH_MAX) as number, BATCH_MAX);

		// The credential is optional: without it the free endpoint is used.
		let apiKey = '';
		try {
			const credentials = await this.getCredentials('ipApiApi');
			apiKey = (credentials?.apiKey as string) ?? '';
		} catch {
			apiKey = '';
		}
		const baseUrl = apiKey ? PRO_BASE : FREE_BASE;

		const staticData = this.getWorkflowStaticData('node') as { cache?: Record<string, CacheEntry> };
		if (cacheTtl > 0 && !staticData.cache) staticData.cache = {};
		const cache = staticData.cache;

		const getCached = (ip: string): IDataObject | undefined => {
			if (!cache) return undefined;
			const hit = cache[ip];
			if (!hit) return undefined;
			if (hit.expiresAt < Date.now()) {
				delete cache[ip];
				return undefined;
			}
			return hit.data;
		};
		const setCached = (ip: string, data: IDataObject) => {
			if (!cache || !ip) return;
			cache[ip] = { expiresAt: Date.now() + cacheTtl * 1000, data };
		};

		/**
		 * Rate-limit aware request: watch `X-Rl` (remaining lookups) and `X-Ttl`
		 * (seconds until reset), and wait before the window runs out rather than
		 * take a 429, and a one hour ban if it keeps going.
		 */
		const request = async (requestOptions: IHttpRequestOptions): Promise<IDataObject> => {
			const response = (await this.helpers.httpRequest({
				...requestOptions,
				json: true,
				returnFullResponse: true,
				ignoreHttpStatusErrors: true,
			})) as { statusCode: number; headers: IDataObject; body: unknown };

			const remaining = Number(response.headers['x-rl'] ?? NaN);
			const ttl = Number(response.headers['x-ttl'] ?? NaN);

			if (response.statusCode === 429) {
				if (!waitOnRateLimit) {
					throw new NodeOperationError(
						this.getNode(),
						`ip-api.com returned 429 (quota exhausted). Retry in ${Number.isFinite(ttl) ? ttl : 60}s or turn on "Wait When Rate Limited"`,
					);
				}
				await new Promise((resolve) =>
					setTimeout(resolve, ((Number.isFinite(ttl) ? ttl : 60) + 1) * 1000),
				);
				return request(requestOptions);
			}

			if (response.statusCode >= 400) {
				throw new NodeOperationError(
					this.getNode(),
					`ip-api.com returned HTTP ${response.statusCode}`,
				);
			}

			// Window exhausted but no 429 yet: wait so it never gets triggered.
			if (waitOnRateLimit && remaining === 0 && Number.isFinite(ttl) && ttl > 0) {
				await new Promise((resolve) => setTimeout(resolve, (ttl + 1) * 1000));
			}

			return response.body as IDataObject;
		};

		const commonQs = (): IDataObject => {
			const qs: IDataObject = {};
			const fields = this.getNodeParameter('fields', 0, DEFAULT_FIELDS) as string[];
			if (fields.length) qs.fields = fields.join(',');
			const lang = this.getNodeParameter('lang', 0, 'en') as string;
			if (lang && lang !== 'en') qs.lang = lang;
			if (apiKey) qs.key = apiKey;
			return qs;
		};

		const out: INodeExecutionData[] = [];

		// --- Bulk lookup --------------------------------------------------------
		if (operation === 'batch') {
			const ipField = this.getNodeParameter('ipField', 0) as string;
			const readPath = (obj: IDataObject, path: string): unknown =>
				path.split('.').reduce<unknown>((acc, key) => (acc as IDataObject)?.[key], obj);

			const perItemIp = items.map((item) => {
				const value = readPath(item.json, ipField);
				return typeof value === 'string' ? value.trim() : '';
			});

			const results = new Map<string, IDataObject>();
			const pending: string[] = [];
			for (const ip of perItemIp) {
				if (!ip || results.has(ip) || pending.includes(ip)) continue;
				const cached = getCached(ip);
				if (cached) results.set(ip, cached);
				else pending.push(ip);
			}

			for (let i = 0; i < pending.length; i += batchSize) {
				const chunk = pending.slice(i, i + batchSize);
				const body = (await request({
					method: 'POST',
					url: `${baseUrl}/batch`,
					qs: commonQs(),
					body: chunk,
				})) as unknown as IDataObject[];

				chunk.forEach((ip, index) => {
					const data = (body?.[index] ?? {}) as IDataObject;
					results.set(ip, data);
					if (data.status === 'success') setCached(ip, data);
				});
			}

			items.forEach((item, index) => {
				const ip = perItemIp[index];
				out.push({
					json: {
						...item.json,
						geo: ip
							? (results.get(ip) ?? { status: 'fail', message: 'no result', query: ip })
							: { status: 'fail', message: `item has no ${ipField} field` },
					},
					pairedItem: { item: index },
				});
			});

			return [out];
		}

		// --- Single lookups -----------------------------------------------------
		for (let i = 0; i < items.length; i++) {
			let data: IDataObject;

			if (operation === 'dns') {
				// The edns endpoint uses a random subdomain so the resolver sends the
				// client subnet; the fixed domain redirects and is slower.
				const random = Array.from({ length: 32 }, () =>
					'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(Math.random() * 36)),
				).join('');
				data = await request({ method: 'GET', url: `http://${random}.edns.ip-api.com/json` });
			} else if (operation === 'mine') {
				data = await request({ method: 'GET', url: `${baseUrl}/json/`, qs: commonQs() });
			} else {
				const query = (this.getNodeParameter('query', i) as string).trim();
				if (!query) {
					throw new NodeOperationError(this.getNode(), 'No IP address or domain to look up', {
						itemIndex: i,
					});
				}
				const cached = getCached(query);
				if (cached) {
					data = cached;
				} else {
					data = await request({
						method: 'GET',
						url: `${baseUrl}/json/${encodeURIComponent(query)}`,
						qs: commonQs(),
					});
					if (data.status === 'success') setCached(query, data);
				}
			}

			out.push({ json: data, pairedItem: { item: i } });
		}

		return [out];
	}
}
