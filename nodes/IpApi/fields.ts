import type { INodePropertyOptions } from 'n8n-workflow';

/**
 * Campos que devuelve ip-api.com. El nombre técnico (`value`) es el que viaja en
 * el parámetro `fields`; el display va en español.
 *
 * Ordenados alfabéticamente por `name`: lo exige el lint de n8n
 * (node-param-options-type-unsorted-items).
 */
export const FIELD_OPTIONS: INodePropertyOptions[] = [
	{ name: 'AS (ASN Y Organización)', value: 'as' },
	{ name: 'Ciudad', value: 'city' },
	{ name: 'Código De Continente', value: 'continentCode' },
	{ name: 'Código De País', value: 'countryCode' },
	{ name: 'Código Postal', value: 'zip' },
	{ name: 'Consulta Resuelta', value: 'query' },
	{ name: 'Continente', value: 'continent' },
	{ name: 'Distrito', value: 'district' },
	{ name: 'DNS Inverso (RDNS)', value: 'reverse' },
	{ name: 'Es Datacenter (Hosting)', value: 'hosting' },
	{ name: 'Es Móvil', value: 'mobile' },
	{ name: 'Es Proxy/VPN/Tor', value: 'proxy' },
	{ name: 'Estado De La Consulta', value: 'status' },
	{ name: 'Huso Horario', value: 'timezone' },
	{ name: 'ISP', value: 'isp' },
	{ name: 'Latitud', value: 'lat' },
	{ name: 'Longitud', value: 'lon' },
	{ name: 'Mensaje De Error', value: 'message' },
	{ name: 'Moneda', value: 'currency' },
	{ name: 'Nombre De La Región', value: 'regionName' },
	{ name: 'Nombre Del ASN', value: 'asname' },
	{ name: 'Offset UTC (Segundos)', value: 'offset' },
	{ name: 'Organización', value: 'org' },
	{ name: 'País', value: 'country' },
	{ name: 'Región (Código)', value: 'region' },
];

/**
 * Selección por defecto: lo útil para enriquecer una alerta de seguridad sin
 * pedir de más. Incluye los tres flags de reputación (proxy/hosting/mobile), que
 * son lo que una base GeoIP offline no te da.
 */
export const DEFAULT_FIELDS = [
	'status',
	'message',
	'country',
	'countryCode',
	'regionName',
	'city',
	'lat',
	'lon',
	'timezone',
	'isp',
	'org',
	'as',
	'asname',
	'mobile',
	'proxy',
	'hosting',
	'query',
];

export const LANG_OPTIONS: INodePropertyOptions[] = [
	{ name: 'Alemán', value: 'de' },
	{ name: 'Chino (Simplificado)', value: 'zh-CN' },
	{ name: 'Español', value: 'es' },
	{ name: 'Francés', value: 'fr' },
	{ name: 'Inglés', value: 'en' },
	{ name: 'Japonés', value: 'ja' },
	{ name: 'Portugués (Brasil)', value: 'pt-BR' },
	{ name: 'Ruso', value: 'ru' },
];
