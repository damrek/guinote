# Publicar el modo online

El modo online funciona en una red local con `npm start`, pero exponerlo a internet pide tres
cosas que el código ya ofrece y una cuarta que decides tú: un proceso que no se cae con un
mensaje malo, un `Origin` comprobado, límites de uso y **TLS delante**. Esta guía cubre la
imagen, las variables, el proxy inverso y los límites.

## Imagen

```bash
docker build -t guinote .
docker run --rm -p 8787:8787 guinote
```

La imagen es de dos etapas: una etapa de compilación (`node:22-bookworm-slim`, con las
dependencias de desarrollo) ejecuta `npm run build` y deja el árbol compilado en `dist/`; la
imagen final parte de `node:22-alpine`, instala solo `ws` (`npm ci --omit=dev`), copia `dist/`
y los estáticos y corre como el usuario `node`. El build ocurre dentro de la imagen, así que
el `Dockerfile` no necesita nada más. El `HEALTHCHECK` pide `GET /` cada 30 s.

## Variables

| Variable | Por defecto | Para qué |
| --- | --- | --- |
| `PORT` | `8787` | Puerto HTTP y del WebSocket (`/ws`). |
| `HOST` | `0.0.0.0` | Interfaz de escucha; `127.0.0.1` si solo habla con el proxy. |
| `ALLOWED_ORIGINS` | vacío | Orígenes extra separados por comas (`https://juego.example`) cuando el navegador y el proxy no comparten host. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` o `error`; filtra los eventos JSON. |
| `NODE_ENV` | `production` | La pone la imagen; no cambia el comportamiento del juego. |

El registro es una línea JSON por evento, por ejemplo:

```json
{"at":"2026-12-03T10:00:00.000Z","level":"info","event":"room.create","code":"ABCDE","seat":0}
```

`warn` y `error` van a stderr. Nunca se registran tokens, manos ocultas ni el contenido del chat.

## Proxy inverso

El WebSocket necesita el *upgrade* explícito. Sin estas líneas la página carga y el «Online» se
queda conectando.

### nginx

```nginx
server {
    listen 443 ssl;
    server_name juego.example;
    # ssl_certificate ...; ssl_certificate_key ...;

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /ws {
        proxy_pass http://127.0.0.1:8787;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}
```

### Caddy

```caddyfile
juego.example {
    reverse_proxy 127.0.0.1:8787
}
```

Caddy negocia el *upgrade* y el certificado solo. Con el proxy delante, arranca el contenedor con
`-e HOST=127.0.0.1 -p 127.0.0.1:8787:8787` para que no sea alcanzable por otro puerto.

## Origen

El servidor acepta el *upgrade* cuando no hay `Origin` (clientes nativos, pruebas), cuando el
origen coincide con el `Host` de la petición o cuando está en `ALLOWED_ORIGINS`. Cualquier otro
recibe `401` y un `ws.origin_rejected` en el registro. Detrás del proxy, `Host` es el dominio
público, así que lo normal es no configurar nada; `ALLOWED_ORIGINS` es para cuando el navegador
llega por otro dominio (por ejemplo, un frontal estático aparte).

## Cabeceras

Cada respuesta (200, 304, 400 y 404) lleva una CSP estricta: `default-src 'self'`, scripts y
estilos solo del propio origen y **sin `unsafe-inline`**, `X-Frame-Options: DENY`,
`Referrer-Policy: no-referrer` y una `Permissions-Policy` que apaga cámara, micrófono y
geolocalización. `connect-src` deja pasar `ws:` y `wss:` para el socket de las salas. Si algún día
sirves arte o conectas a otro dominio, amplía `img-src`/`connect-src` en `securityHeaders()`
(`server.ts`); un `<script>` o un `style="..."` inline dejará de funcionar.

## Límites

- **Chat:** 10 mensajes cada 10 segundos por conexión.
- **Salas:** 5 creaciones por minuto y dirección de cliente.
- **Entradas:** 30 intentos de unirse por minuto y dirección de cliente.
- **Conexiones:** 12 WebSockets simultáneos por dirección; el resto se cierra con `1013`.
- El servidor manda un *ping* cada 30 s y cierra el socket que no contesta: una conexión muerta no
  bloquea la mesa. Si un humano no actúa en 45 s, la IA juega ese asiento hasta que vuelva.
- El registro de salas se barre solo y hay un máximo de 200 salas abiertas.

El límite de salas usa la dirección de la conexión. Detrás de un proxy esa dirección es la del
proxy, así que todas las personas comparten el cupo: si esperas muchas salas simultáneas, limita
en el proxy y sube el cupo con `createServer({limits})` desde tu propio arranque o deja el
servidor accesible solo desde el proxy. `X-Forwarded-For` no se usa para decidir, porque se puede
falsificar.

## Antes de abrirlo

- **TLS siempre**: el token de reconexión y el estado de la partida viajan por la misma conexión.
- Una sala se entra por su código de cinco letras; no hay contraseña. No publiques códigos en
  sitios abiertos.
- El servidor no guarda nada en disco: reiniciar borra salas y partidas en curso.
- Comprueba el despliegue con `curl -sI https://juego.example/` (200 y `ETag`) y creando una sala
  desde el navegador.
