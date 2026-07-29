import type { INodePropertyOptions } from 'n8n-workflow';

/**
 * Fields returned by ip-api.com. The technical name (`value`) is what travels in
 * the `fields` query parameter.
 *
 * Sorted alphabetically by `name`, which the n8n lint rule
 * (node-param-options-type-unsorted-items) requires.
 */
export const FIELD_OPTIONS: INodePropertyOptions[] = [
	{ name: 'AS (ASN and Organization)', value: 'as' },
	{ name: 'ASN Name', value: 'asname' },
	{ name: 'City', value: 'city' },
	{ name: 'Continent', value: 'continent' },
	{ name: 'Continent Code', value: 'continentCode' },
	{ name: 'Country', value: 'country' },
	{ name: 'Country Code', value: 'countryCode' },
	{ name: 'Currency', value: 'currency' },
	{ name: 'District', value: 'district' },
	{ name: 'Error Message', value: 'message' },
	{ name: 'Is Datacenter (Hosting)', value: 'hosting' },
	{ name: 'Is Mobile', value: 'mobile' },
	{ name: 'Is Proxy/VPN/Tor', value: 'proxy' },
	{ name: 'ISP', value: 'isp' },
	{ name: 'Latitude', value: 'lat' },
	{ name: 'Longitude', value: 'lon' },
	{ name: 'Organization', value: 'org' },
	{ name: 'Query Status', value: 'status' },
	{ name: 'Region (Code)', value: 'region' },
	{ name: 'Region Name', value: 'regionName' },
	{ name: 'Resolved Query', value: 'query' },
	{ name: 'Reverse DNS (rDNS)', value: 'reverse' },
	{ name: 'Timezone', value: 'timezone' },
	{ name: 'UTC Offset (Seconds)', value: 'offset' },
	{ name: 'ZIP Code', value: 'zip' },
];

/**
 * Default selection: enough to enrich a security alert without asking for more
 * than needed. Includes the three reputation flags (proxy, hosting, mobile) that
 * an offline GeoIP database does not give you.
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
	{ name: 'Chinese (Simplified)', value: 'zh-CN' },
	{ name: 'English', value: 'en' },
	{ name: 'French', value: 'fr' },
	{ name: 'German', value: 'de' },
	{ name: 'Japanese', value: 'ja' },
	{ name: 'Portuguese (Brazil)', value: 'pt-BR' },
	{ name: 'Russian', value: 'ru' },
	{ name: 'Spanish', value: 'es' },
];
