#!/usr/bin/env node
/**
 * Smoke test against the live ip-api.com service, without n8n in the way.
 * Covers the four node paths and the rate-limit headers.
 *
 * Usage: node tools/smoke.mjs
 */

const results = [];
const check = (name, ok, detail) => {
	results.push(ok);
	console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`);
};

const FIELDS =
	'status,message,country,countryCode,regionName,city,lat,lon,timezone,isp,org,as,asname,mobile,proxy,hosting,query';

// 1. single lookup
const r1 = await fetch(`http://ip-api.com/json/8.8.8.8?fields=${FIELDS}`);
const j1 = await r1.json();
check('single lookup (8.8.8.8)', j1.status === 'success' && j1.countryCode === 'US',
	`${j1.isp} / ${j1.countryCode} / hosting=${j1.hosting}`);
check('rate limit headers present', r1.headers.get('x-rl') !== null && r1.headers.get('x-ttl') !== null,
	`X-Rl=${r1.headers.get('x-rl')} X-Ttl=${r1.headers.get('x-ttl')}s`);

// 2. language
const r2 = await fetch('http://ip-api.com/json/8.8.8.8?fields=country&lang=es');
const j2 = await r2.json();
check('language parameter', j2.country === 'Estados Unidos', j2.country);

// 3. bulk lookup, which is what the batch operation uses
const ips = ['8.8.8.8', '1.1.1.1', '203.0.113.55', '192.168.1.1'];
const r3 = await fetch(`http://ip-api.com/batch?fields=${FIELDS}`, {
	method: 'POST',
	headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify(ips),
});
const j3 = await r3.json();
check('bulk lookup', Array.isArray(j3) && j3.length === ips.length,
	`${j3.length} results in a single request`);
check('bulk preserves input order', j3[0]?.query === '8.8.8.8' && j3[1]?.query === '1.1.1.1');
check('private IP fails cleanly', j3[3]?.status === 'fail', `192.168.1.1 -> ${j3[3]?.message}`);

// 4. own IP
const r4 = await fetch('http://ip-api.com/json/?fields=status,query,country,isp');
const j4 = await r4.json();
check('own IP lookup', j4.status === 'success', `${j4.query} / ${j4.country}`);

// 5. domain names are accepted, unlike ipquery.io
const r5 = await fetch('http://ip-api.com/json/git.sockets.ar?fields=status,query,country,isp');
const j5 = await r5.json();
check('accepts domain names', j5.status === 'success', `${j5.query} / ${j5.isp}`);

// 6. reputation flags on a known datacenter address
const r6 = await fetch('http://ip-api.com/json/45.33.32.156?fields=status,hosting,proxy,mobile,as');
const j6 = await r6.json();
check('reputation flags present',
	typeof j6.hosting === 'boolean' && typeof j6.proxy === 'boolean' && typeof j6.mobile === 'boolean',
	`hosting=${j6.hosting} proxy=${j6.proxy} mobile=${j6.mobile}`);

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} OK`);
process.exit(failed ? 1 : 0);
