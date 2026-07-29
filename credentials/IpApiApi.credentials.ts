import type { ICredentialTestRequest, ICredentialType, INodeProperties } from 'n8n-workflow';

/**
 * ip-api.com credential - OPTIONAL.
 *
 * The node works without it, on the free endpoint (`http://ip-api.com`, 45
 * lookups per minute, plain HTTP, no commercial use under their terms). Give it
 * an API key and the target becomes `https://pro.ip-api.com`, served over TLS
 * and with no request limit.
 *
 * n8n 2.32 translates node parameters but not credential fields, so this text
 * stays in English whatever N8N_DEFAULT_LOCALE says.
 */
export class IpApiApi implements ICredentialType {
	name = 'ipApiApi';

	displayName = 'IP-API API';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key (Pro)',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Key for the ip-api.com pro service. With a key, lookups go to https://pro.ip-api.com over TLS with no request limit; without credentials the node uses the free endpoint over plain HTTP',
		},
	];

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://pro.ip-api.com',
			url: '/json/8.8.8.8',
			method: 'GET',
			qs: {
				key: '={{$credentials.apiKey}}',
				fields: 'status,message',
			},
		},
		rules: [
			{
				type: 'responseSuccessBody',
				properties: {
					key: 'status',
					value: 'fail',
					message: 'ip-api.com rejected the API key',
				},
			},
		],
	};
}
