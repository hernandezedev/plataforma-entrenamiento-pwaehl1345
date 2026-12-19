# Plataforma de entrenamiento — versión de prueba PWA

Esta carpeta contiene únicamente los archivos estáticos necesarios para publicar la aplicación mediante GitHub Pages.

## Seguridad y privacidad

- La página publicada es accesible públicamente por Internet. No introduzcas nombres reales ni resultados personales durante las pruebas.
- Los registros se almacenan localmente en el navegador del dispositivo. No se sincronizan con GitHub.
- No contiene servidor PowerShell, respaldos de datos, claves ni archivos internos del proyecto.
- Para desplegar cambios del shell, incrementa `CACHE_VERSION` en `service-worker.js`. Las tres campanas del temporizador se sirven desde `sounds/` y se precargan en la caché offline (versión v12).

## Publicación

En GitHub, crea un repositorio dedicado. Sube el contenido de esta carpeta a la raíz de la rama `main`. Después, ve a Settings → Pages → Build and deployment, selecciona `Deploy from a branch`, rama `main` y carpeta `/(root)`, y guarda. Espera a que termine la publicación.

El manifiesto y el Service Worker usan rutas relativas para admitir un sitio de proyecto bajo `https://USUARIO.github.io/REPOSITORIO/`.


## Actualizaciones automáticas (v12)

La app comprueba actualizaciones al abrirse, al volver al primer plano, al recuperar conexión y cada cinco minutos mientras está visible. El Service Worker nuevo puede activarse inmediatamente y elimina las cachés antiguas de la aplicación. La interfaz se recarga al aplicar la actualización si el temporizador está inactivo; si hay una fase activa o pausada, espera a que el reloj termine o se reinicie para no interrumpir un entrenamiento. La descarga requiere conexión; sin conexión se mantiene la versión almacenada.

Para probar: publica v12, abre la app instalada con conexión y espera a que compruebe la actualización. Para una prueba reproducible posterior, incrementa `CACHE_VERSION` en cada despliegue.
