import type { ICredentialTestRequest, ICredentialType, INodeProperties } from 'n8n-workflow';

/**
 * Credencial de ip-api.com - OPCIONAL.
 *
 * El nodo funciona sin credencial usando el endpoint gratuito
 * (`http://ip-api.com`, 45 req/min, HTTP sin TLS, sin uso comercial según los
 * términos del servicio). Cargar una API key cambia el destino a
 * `https://pro.ip-api.com` (TLS, sin límite de requests).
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
				'Clave del servicio pro de ip-api.com. Con clave, las consultas salen por https://pro.ip-api.com (TLS y sin límite de requests); sin credencial, el nodo usa el endpoint gratuito por HTTP',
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
					message: 'La API key fue rechazada por ip-api.com',
				},
			},
		],
	};
}
