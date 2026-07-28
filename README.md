# n8n-nodes-ip-api

Nodo community de [n8n](https://n8n.io) para **[ip-api.com](https://ip-api.com/docs)**: geolocaliza
y enriquece direcciones IP. UI en español. Pensado como **pieza de enriquecimiento reusable** -
sirve igual para alertas de un SIEM, bans de CrowdSec, logins de una app o un bot de WhatsApp.

## Qué da

País, región, ciudad, código postal, lat/lon, huso horario, moneda, ISP, organización, ASN
(`as`, `asname`), rDNS, y los tres flags que una base GeoIP offline no trae:
**`proxy`** (VPN/Tor), **`hosting`** (datacenter) y **`mobile`**.

## Operaciones

| Operación | Endpoint | Para qué |
|---|---|---|
| **Consultar IP** | `GET /json/{query}` | Una IP o un dominio |
| **Consulta en Lote** | `POST /batch` | Toma la IP de cada item de entrada y consulta **hasta 100 por request** |
| **Consultar Mi IP** | `GET /json/` | La IP pública desde la que sale n8n |
| **Consultar DNS del Cliente** | `edns.ip-api.com/json` | Servidor DNS que resolvió y su geo |

## Tres cosas que el nodo hace por vos

1. **Lote real**: 100 IPs en un request. Enriquecer 100 alertas cuesta 1 consulta, no 100.
2. **Rate limit**: lee los headers `X-Rl` (restantes) y `X-Ttl` (segundos al reset) y espera antes
   de agotarlos. El endpoint gratuito da **45 consultas/minuto** (15/min en lote) y pasarse
   repetidamente termina en **bloqueo de una hora**.
3. **Caché por IP** con TTL (default 1 h) en los datos estáticos del workflow. En alertas de
   seguridad la misma IP atacante se repite muchísimo.

Además está marcado `usableAsTool`, así que n8n genera la variante **IP-API Tool** y un AI Agent
puede geolocalizar por su cuenta durante un triage.

## Credencial: opcional

Sin credencial usa el endpoint **gratuito** por HTTP (`http://ip-api.com`). Cargando una API key
pasa a `https://pro.ip-api.com` con TLS y sin límite de consultas.

> El endpoint gratuito no admite uso comercial según los términos de ip-api.com, y va **sin TLS**:
> las IPs consultadas viajan en claro. Para producción con clientes, key pro.

## Uso típico: enriquecer alertas de Wazuh

```
[Wazuh Trigger] > [IP-API: Consulta en Lote, Campo Con La IP = data.srcip] > [IF geo.proxy || geo.hosting] > [aviso]
```

El resultado se agrega a cada item bajo la clave **`geo`**, sin pisar el contenido original de la
alerta. Las IPs privadas devuelven `status: "fail"` con `message: "private range"` y no rompen el
flujo.

## Desarrollo

```bash
npm install
npm run build          # tsc + iconos
npm run lint
node tools/smoke.mjs   # 9 chequeos contra ip-api.com real (endpoint gratuito)
```

> **No correr `npm run lintfix` sobre strings con acentos**: el autofix de sentence-case de
> `eslint-plugin-n8n-nodes-base` corrompe UTF-8.

## Instalación (custom folder)

```bash
npm run build && npm pack
docker cp n8n-nodes-ip-api-0.1.0.tgz <container>:/tmp/
docker exec -u root <container> sh -c "cd /tmp && tar xzf n8n-nodes-ip-api-0.1.0.tgz \
  && mkdir -p /home/node/.n8n/custom/n8n-nodes-ip-api \
  && cp -r package/package.json package/dist /home/node/.n8n/custom/n8n-nodes-ip-api/ \
  && chown -R node:node /home/node/.n8n/custom"
docker compose restart n8n
```

Tipo del nodo: `CUSTOM.ipApi` (y `CUSTOM.ipApiTool` para agentes).

## Licencia

MIT.
