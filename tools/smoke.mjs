#!/usr/bin/env node
/**
 * Smoke test contra ip-api.com (endpoint gratuito), sin n8n de por medio.
 * Verifica los cuatro caminos del nodo y el manejo del rate limit.
 *
 * Uso: node tools/smoke.mjs
 */

const results = [];
const check = (name, ok, detail) => {
	results.push(ok);
	console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`);
};

const FIELDS =
	'status,message,country,countryCode,regionName,city,lat,lon,timezone,isp,org,as,asname,mobile,proxy,hosting,query';

// 1. consulta simple
const r1 = await fetch(`http://ip-api.com/json/8.8.8.8?fields=${FIELDS}`);
const j1 = await r1.json();
check('consulta simple (8.8.8.8)', j1.status === 'success' && j1.countryCode === 'US',
	`${j1.isp} · ${j1.countryCode} · hosting=${j1.hosting}`);
check('headers de rate limit presentes', r1.headers.get('x-rl') !== null && r1.headers.get('x-ttl') !== null,
	`X-Rl=${r1.headers.get('x-rl')} X-Ttl=${r1.headers.get('x-ttl')}s`);

// 2. idioma
const r2 = await fetch(`http://ip-api.com/json/8.8.8.8?fields=country&lang=es`);
const j2 = await r2.json();
check('idioma español', j2.country === 'Estados Unidos', j2.country);

// 3. lote (lo que usa la operación batch)
const ips = ['8.8.8.8', '1.1.1.1', '203.0.113.55', '192.168.1.1'];
const r3 = await fetch(`http://ip-api.com/batch?fields=${FIELDS}`, {
	method: 'POST',
	headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify(ips),
});
const j3 = await r3.json();
check('consulta en lote', Array.isArray(j3) && j3.length === ips.length,
	`${j3.length} resultados de ${ips.length} IPs en 1 request`);
check('el lote respeta el orden de entrada', j3[0]?.query === '8.8.8.8' && j3[1]?.query === '1.1.1.1');
check('IP privada devuelve fail (no rompe)', j3[3]?.status === 'fail',
	`192.168.1.1 > ${j3[3]?.message}`);

// 4. IP propia
const r4 = await fetch('http://ip-api.com/json/?fields=status,query,country,isp');
const j4 = await r4.json();
check('consultar mi IP', j4.status === 'success', `${j4.query} · ${j4.country}`);

// 5. dominio en vez de IP
const r5 = await fetch('http://ip-api.com/json/git.sockets.ar?fields=status,query,country,isp');
const j5 = await r5.json();
check('acepta dominio', j5.status === 'success', `${j5.query} · ${j5.isp}`);

// 6. flags de reputación sobre un datacenter conocido
const r6 = await fetch('http://ip-api.com/json/45.33.32.156?fields=status,hosting,proxy,mobile,as');
const j6 = await r6.json();
check('flags proxy/hosting/mobile presentes',
	typeof j6.hosting === 'boolean' && typeof j6.proxy === 'boolean' && typeof j6.mobile === 'boolean',
	`hosting=${j6.hosting} proxy=${j6.proxy} mobile=${j6.mobile}`);

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} OK`);
process.exit(failed ? 1 : 0);
