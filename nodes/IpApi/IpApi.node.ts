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
 * IP-API - geolocalización y enriquecimiento de IPs.
 *
 * Programático (no declarativo) porque las tres cosas que hacen útil al nodo no
 * se pueden expresar con `routing`:
 *   1. **lote**: junta las IPs de todos los items y las manda de a 100 en un
 *      solo request (`POST /batch`), en vez de una request por item;
 *   2. **rate limit**: lee los headers `X-Rl`/`X-Ttl` y puede esperar en vez de
 *      comerse el 429 y el ban de una hora;
 *   3. **caché** por IP con TTL, que en alertas de seguridad ahorra la mayoría
 *      de las consultas (la misma IP atacante repite muchísimo).
 */
export class IpApi implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'IP-API',
		name: 'ipApi',
		icon: 'file:ipApi.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description: 'Geolocaliza y enriquece direcciones IP con ip-api.com',
		defaults: { name: 'IP-API' },
		inputs: ['main'],
		outputs: ['main'],
		usableAsTool: true,
		credentials: [{ name: 'ipApiApi', required: false }],
		properties: [
			{
				displayName:
					'Sin credencial, el nodo usa el endpoint gratuito de ip-api.com por HTTP (45 consultas/minuto, 15/minuto en lote, sin uso comercial según sus términos). Cargá una API key para usar el endpoint pro por HTTPS y sin límite.',
				name: 'tierNotice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Operación',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				default: 'lookup',
				options: [
					{
						name: 'Consulta en Lote',
						value: 'batch',
						action: 'Consultar varias IP en lote',
						description:
							'Toma la IP de cada item de entrada y consulta hasta 100 por request. Es la opción eficiente para enriquecer muchas alertas.',
					},
					{
						name: 'Consultar DNS Del Cliente',
						value: 'dns',
						action: 'Consultar el DNS del cliente',
						description: 'Devuelve el servidor DNS que resolvió la consulta y su geolocalización',
					},
					{
						name: 'Consultar IP',
						value: 'lookup',
						action: 'Consultar una IP',
						description: 'Geolocaliza una IP o un dominio',
					},
					{
						name: 'Consultar Mi IP',
						value: 'mine',
						action: 'Consultar la IP propia',
						description: 'Geolocaliza la IP pública desde la que sale n8n',
					},
				],
			},

			{
				displayName: 'IP O Dominio',
				name: 'query',
				type: 'string',
				default: '',
				required: true,
				placeholder: '8.8.8.8',
				displayOptions: { show: { operation: ['lookup'] } },
				description: 'Dirección IP (v4 o v6) o nombre de dominio a geolocalizar',
			},
			{
				displayName: 'Campo Con La IP',
				name: 'ipField',
				type: 'string',
				default: 'ip',
				required: true,
				placeholder: 'data.srcip',
				displayOptions: { show: { operation: ['batch'] } },
				description:
					'Nombre del campo de cada item que contiene la IP. Admite rutas anidadas con puntos, por ejemplo data.srcip para una alerta de Wazuh.',
			},

			{
				displayName: 'Campos',
				name: 'fields',
				type: 'multiOptions',
				default: [...DEFAULT_FIELDS],
				options: FIELD_OPTIONS,
				displayOptions: { show: { operation: ['lookup', 'batch', 'mine'] } },
				description:
					'Datos a pedir. Menos campos = respuesta más liviana. DNS Inverso (rDNS) hace la consulta notablemente más lenta.',
			},
			{
				displayName: 'Idioma',
				name: 'lang',
				type: 'options',
				default: 'en',
				options: LANG_OPTIONS,
				displayOptions: { show: { operation: ['lookup', 'batch', 'mine'] } },
				description:
					'Idioma de ciudad, región y país. Conviene dejarlo en inglés si después se compara contra listas de países.',
			},

			{
				displayName: 'Opciones',
				name: 'options',
				type: 'collection',
				placeholder: 'Agregar Opción',
				default: {},
				options: [
					{
						displayName: 'Esperar Si Se Agota El Límite',
						name: 'waitOnRateLimit',
						type: 'boolean',
						default: true,
						description:
							'Si el nodo espera los segundos que indica el header X-Ttl cuando se agotan las consultas del minuto. Desactivado, un exceso devuelve error 429 y puede derivar en un bloqueo de una hora.',
					},
					{
						displayName: 'Tamaño Del Lote',
						name: 'batchSize',
						type: 'number',
						default: BATCH_MAX,
						typeOptions: { minValue: 1, maxValue: BATCH_MAX },
						description: 'Cuántas IP se mandan por request en la consulta en lote. El máximo de ip-api.com es 100.',
					},
					{
						displayName: 'TTL De Caché (Segundos)',
						name: 'cacheTtl',
						type: 'number',
						default: 3600,
						typeOptions: { minValue: 0 },
						description:
							'Cuánto se reutiliza el resultado de una IP ya consultada, dentro del mismo workflow. 0 desactiva la caché.',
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

		// Credencial opcional: sin ella se usa el endpoint gratuito.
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
		 * Request con conciencia del rate limit: mira `X-Rl` (consultas restantes)
		 * y `X-Ttl` (segundos hasta el reset) y espera antes de agotar la ventana,
		 * en vez de cobrarse un 429 (y, si insiste, un bloqueo de una hora).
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
						`ip-api.com devolvió 429 (límite agotado). Reintentá en ${Number.isFinite(ttl) ? ttl : 60}s o activá "Esperar Si Se Agota el Límite"`,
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
					`ip-api.com devolvió HTTP ${response.statusCode}`,
				);
			}

			// Ventana agotada pero todavía sin 429: se espera para no gatillarlo.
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

		// --- Consulta en lote ---------------------------------------------------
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
							? (results.get(ip) ?? { status: 'fail', message: 'sin resultado', query: ip })
							: { status: 'fail', message: `el item no trae el campo ${ipField}` },
					},
					pairedItem: { item: index },
				});
			});

			return [out];
		}

		// --- Consultas individuales --------------------------------------------
		for (let i = 0; i < items.length; i++) {
			let data: IDataObject;

			if (operation === 'dns') {
				// El endpoint edns usa un subdominio aleatorio para que el resolver
				// mande el client subnet; el dominio fijo redirige y es más lento.
				const random = Array.from({ length: 32 }, () =>
					'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(Math.random() * 36)),
				).join('');
				data = await request({ method: 'GET', url: `http://${random}.edns.ip-api.com/json` });
			} else if (operation === 'mine') {
				data = await request({ method: 'GET', url: `${baseUrl}/json/`, qs: commonQs() });
			} else {
				const query = (this.getNodeParameter('query', i) as string).trim();
				if (!query) {
					throw new NodeOperationError(this.getNode(), 'Falta la IP o el dominio a consultar', {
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
