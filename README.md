# Cena Navideña entre Amigos 2026

Formulario de confirmación para la cena. Un solo Worker de Cloudflare (mismo patrón que Solvia):
sirve el sitio estático de `public/` y la API en `/api/*`, con los datos en D1.

## Privacidad

- Las respuestas individuales (nombre, contacto, votos y elecciones de cada invitado) **solo las ve y exporta la cuenta organizadora** en la pestaña *Admin.* o con `/api/admin/*`, protegidas por el secreto `ADMIN_SECRET`. La cuenta organizadora también puede copiar el enlace personal de cada invitado (botón *Copiar enlace* en *Admin.*) para reenviárselo; ese token solo sale por `GET /api/admin/guests`.
- Sin `ADMIN_SECRET` configurado, todo `/api/admin/*` responde 401.
- Públicamente solo se muestran totales (confirmados, mínimo y conteo de votos). No hay lista de nombres.
- Cada invitado ve únicamente su propia ficha, con su enlace personal (`/#/ficha/<alias>?k=<token>`); el token es aleatorio.

## Reglas

- Mínimo: 8 personas confirmadas (sin tope máximo). Cierre: 10-dic-2026 18:00 (UTC−5). Validados en el servidor.
- Proteína y postre: votación grupal. Arroz y ensalada: elección individual.
- Alias automático `nombre-apellido`; celular ecuatoriano de 10 dígitos (`09XXXXXXXX`).
- El enlace personal se muestra en pantalla al confirmar y en *Mi ficha*. Los botones «Enviar por correo» o «Enviar por WhatsApp» abren tu propio correo o WhatsApp con el mensaje listo; el envío lo haces tú desde tu dispositivo, sin servicios externos ni credenciales.

## Opciones del menú

Todo está en `src/config.ts` (proteínas, postres, arroces, ensaladas, canales, mínimo de confirmados y fecha de cierre).

## Desarrollo local

```bash
npm install
echo 'ADMIN_SECRET=cambia-esto' > .dev.vars
npm run db:migrate:local
npm run dev        # http://localhost:8787
npm test && npm run typecheck
```

## Despliegue (lo ejecuta el dueño de la cuenta)

```bash
npx wrangler login
npx wrangler d1 create formulario-navidad-2026   # copia el database_id en wrangler.jsonc
npm run db:migrate:remote
openssl rand -base64 24 | npx wrangler secret put ADMIN_SECRET
npm run deploy
```

Después de `d1 create`, agrega `"database_id": "<id>"` dentro del bloque `d1_databases` de `wrangler.jsonc`.
