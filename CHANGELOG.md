## 2026-12-04 — CryAI encuadre inteligente
- Endpoint Premium autenticado `/api/ai/photo-focus`, reutiliza Gemini y valida coordenadas porcentuales.
- Sin cambios de esquema de datos. Pendiente de pruebas y despliegue.

# Bitácora de CryApp Railway

Registro permanente. Antes de modificar CryApp, consultar este archivo en main y revisar los commits recientes de ambas ramas. Después de cada cambio, registrar fecha, rama, archivos, motivo, commit, pruebas, despliegue y pendientes. No registrar secretos ni datos personales.

## 2026-12-03 — Consanguinidad
- Rama: railway-frontend.
- Archivo: web/js/app.js.
- Error: expresión regular de normalización de sexo con barras invertidas duplicadas; podía eliminar caracteres de Gallo/Gallina e impedir su clasificación.
- Corrección: rango Unicode de marcas combinantes correctamente escapado.
- Commit: b91d9e2d425d6291ecaaf1c06222ceed68e11905.
- Pruebas: seis casos de normalización (Gallo, Gallina, Macho, Hembra, espacios y acentos) aprobados en aislamiento.
- Despliegue y prueba autenticada: pendientes de confirmación.
- Sin cambios de API, base de datos, Stripe ni TrueNAS.

## Arquitectura verificada el 2026-12-03
- Railway practical-stillness / production: CryApp-Web usa railway-frontend; CryApp_Truenas_Scarlet y refreshing-energy usan main; Postgres y almacenamiento cryapp-fotos independientes.
- Historial anterior: consultar Git; no se reconstruye como si estuviera verificado.

## 2026-12-03 — Identificación de pollitos en Pedigrí
- API en main: b80badb87deb0a9c9799ececf1a00c09fd3df882. Interfaz en railway-frontend: f14c79ec2120df90581a0f67b7ff3cf764854240.
- Se portaron el formulario, los marcadores de patas y nariz, los estilos móviles y la imagen original de TrueNAS. El registro de Railway se guarda por cuenta y ejemplar; se reutiliza cryapp_module_records.
- Pedigrí conserva el acceso para Intermedio y Premium. La identificación se muestra en pantalla y se conserva el formato PDF existente.
- Pruebas: sintaxis de JavaScript, SHA-256 de la imagen original, lectura y edición, selección múltiple y aislamiento entre cuentas con dependencias simuladas.
- API publicada en Railway. La prueba de guardado con una cuenta real queda por realizar.

## 2026-12-03 — Registro de ejemplares por placa
- Copias Git: backup/pre-registro-placa-20261203-api y backup/pre-registro-placa-20261203-web. Railway Hobby no permite copia manual del volumen de Postgres.
- API en main: el alta requiere número y color de placa, con nombre opcional. Los registros anteriores sin placa siguen siendo editables. Se conserva su identificador interno.
- Interfaz en railway-frontend (28b0c3f40a13fe6b4b43f582f0db650409891255): placa primero en fichas y selectores, opciones de cresta recuperadas de TrueNAS, Josco, Rubio/indio y Jabao/bulico. La importación CSV usa las mismas reglas.
- Botones independientes para cámara trasera y galería, con vista previa y carga al mismo ejemplar al reintentar una foto.
- Pruebas: sintaxis JavaScript, alta sin nombre, edición de registros anteriores, opciones heredadas y configuración de ambos controles de fotografía. Prueba física en móvil pendiente.

## 2026-12-03 — Foto de ejemplares y actividad del Dashboard
- Interfaz en railway-frontend (b0871a63274cd1c127a527bba450f2b3ae8bf341). Se ocultan los selectores de archivo nativos y se conserva Cámara y Galería.
- Actividad reciente carga los ejemplares en Básico y añade eventos en Intermedio y Premium. Admite fechas alternativas, conserva registros sin fecha y muestra un estado de error si falla la carga.
- Registrar evento desde el Dashboard abre el formulario. Sintaxis JS y representación del historial probadas en aislamiento.

## 2026-12-03 — Contadores del Dashboard
- Interfaz en railway-frontend (964340cc8894ba96e9dc46ac80b6f04abc54b8a3). Se retiró la animación que podía sobrescribir los valores y se independizó la carga de cada contador. Los errores muestran un guion y la opción de reintentar.
- Prueba simulada: se verificaron registros existentes, conteo cero real, historial, respuesta lenta de Marketplace y error de estadísticas.

## 2026-12-03 — Mensajes y notificaciones de publicaciones
- Respaldo Git previo en backup/pre-mensajes-avisos-20261203-api y backup/pre-mensajes-avisos-20261203-web.
- API en main: oculta cuentas eliminadas e inactivas en el directorio, bloquea consultas y envíos a ellas y carga conversaciones existentes. La presencia expira tras 45 segundos. El historial queda conservado.
- Interfaz en railway-frontend (74c293df290077329e86fbd9da6c8b4dcaeadf27): estado verde o rojo, reloj del aviso, enlace a Marketplace según el plan, y marcado de avisos por cuenta y navegador.
- Las cuentas activas de todos los planes reciben avisos dentro de la app sobre nuevas publicaciones de ejemplares de terceros. Se consultan hasta 100 publicaciones activas de los últimos 30 días, a partir del cambio.
- Validación: sintaxis JavaScript y API simulada. Prueba autenticada entre dos cuentas pendiente.

## 2026-12-03 — Rediseño de Mensajes
- Web: c5a9ecedd1a7e315d8caa188ec616b5c9064ea99. Respaldo previo: backup/pre-diseno-chat-20261203-web.
- Directorio compacto, presencia, conversaciones en grafito y rojo oscuro, y navegación en una sola vista por vez en móvil. Se conserva el flujo de texto y perfiles.
- Se descartan respuestas de un hilo anterior si el usuario cambia de conversación. Sintaxis JS validada. Prueba visual autenticada pendiente.

## 2026-12-03 — Desplazamiento, móvil y emojis en Mensajes
- Web: 6c4f2f46643127580e48fd40e8fbb2948de26933. Respaldo: backup/pre-chat-movil-emojis-20261203-web.
- Desplazamiento independiente en la lista de contactos, posición preservada al actualizar la presencia, chat móvil ajustado al área visible del teclado y selector de emojis en el campo de texto.
- Sintaxis JavaScript comprobada. Prueba en un teléfono físico pendiente.

## 2026-12-03 — Ubicación de los contactos en chat móvil
- Web: 0dc7f4e685c9ad217ed457bd2a9be796e4828edf. Respaldo: backup/pre-panel-contactos-movil-20261203-web.
- El selector móvil de la barra inferior se limita a la navegación principal. El panel de contactos vuelve al flujo de Mensajes y conserva su desplazamiento independiente.
- Sintaxis y selectores validados. Prueba física en Brave Android pendiente.

## 2026-12-03 — Avisos de mensajes nuevos
- Respaldos: backup/pre-campana-mensajes-20261203-api y backup/pre-campana-mensajes-20261203-web.
- Web (18c1bafc4610f274e44532e11cc40db3aae1ae17): campana animada, vibración compatible, aviso con remitente y vista previa, y acceso a la conversación desde la campana.
- API: avisos por destinatario y cursor de lectura por conversación. Solo los mensajes posteriores al cambio generan avisos. Se conserva el historial.
- Sintaxis y comportamiento del aviso comprobados en pruebas simuladas. Prueba entre dos cuentas reales pendiente.

## 2026-12-03 — Privacidad de conversaciones
- Respaldos: backup/pre-privacidad-chat-20261203-api y backup/pre-privacidad-chat-20261203-web.
- API: identifica al usuario autenticado, restringe las filas a ambos participantes, elimina el listado genérico de mensajes y desactiva el caché de respuestas privadas.
- Web (b8d36f5dd78e0aaf146869a32165430747b8d1af): verifica sesión, destinatario y remitente antes de dibujar mensajes. Limpia la conversación abierta si cambia la sesión en otra pestaña.
- Tres cuentas simuladas: solo participantes, aislamiento entre conversaciones y rechazo de identidad incoherente. Verificación con cuentas reales pendiente.

## 2026-12-03 — Historial por ejemplar
- Web (38fb2f64fd0f1db6e3af714a617afdf0c9ca8113). Respaldos previos: backup/pre-historial-ejemplar-20261203-web y backup/pre-historial-ejemplar-20261203-main.
- Historial dentro de la ficha y acceso autenticado desde el QR. Reúne fechas, placa actual, observaciones, cruces disponibles y fichas de salud guardadas por la cuenta en el navegador. Enlaces a galería y QR.
- Las nuevas entradas de salud se vinculan por ID del ejemplar. Los cambios anteriores de placa carecen de registro de auditoría.
- Sintaxis y orden cronológico comprobados con datos simulados. Se formalizó en AGENTS.md la obligación de respaldar cada rama antes de editar.

## 2026-12-03 — Notificaciones push de Mensajes
- Respaldos verificados: backup/pre-push-mensajes-20261203-api y backup/pre-push-mensajes-20261203-web.
- Web (dfc998ee69f0f7405564201c07b76f135b3b46fa): activación, desactivación y prueba en Configuración. Manifest y service worker para avisos genéricos, con destino a Mensajes al tocar el aviso.
- API: suscripciones por cuenta, clave VAPID persistente en Postgres y envío de avisos al destinatario sin incluir nombre, texto ni datos del mensaje. El envío push se realiza después de guardar el mensaje.
- Sintaxis y flujo con proveedor y base simulados verificados. Prueba física con navegador compatible pendiente.

## 2026-12-03 — Diagnóstico de activación push
- Web (6e40f18c5e9b5bbf39669aeb2d20a8b938270516). Respaldos verificados: backup/pre-diagnostico-push-20261203-web y backup/pre-diagnostico-push-20261203-main.
- La web valida la clave de notificaciones y la entrega al navegador como bytes. Los fallos de registro y los permisos bloqueados muestran instrucciones en español. Se sirve el manifiesto como JSON.
- Pruebas: sintaxis, clave y mensajes de error simulados. Recepción en el teléfono pendiente.

## 2026-12-03 — Búsqueda y calendario de cruces
- Respaldos verificados: backup/pre-busqueda-calendario-20261203-main y backup/pre-busqueda-calendario-20261203-web.
- Web (96ec3b8d72b3d074bf6278460b0216d8f2972ff3): la búsqueda combina número de placa y color. El calendario y la campana muestran fechas de incubación y revisiones a partir del inicio registrado.
- API: fecha de incubación opcional y editable por la cuenta propietaria. Los cruces existentes conservan sus datos y pueden programarse desde el calendario.
- Pruebas simuladas: búsquedas con ceros iniciales y tildes, fechas cruzando el año, rechazo de fecha inválida y persistencia/limpieza de la fecha.

## 2026-12-03 — Fotos y notas de voz en Mensajes
- Respaldos verificados: backup/pre-adjuntos-chat-20261203-api y backup/pre-adjuntos-chat-20261203-web.
- Web (04f7ede9e070645922d9ad8ac820be820b623b11): selección de foto, grabación de voz de hasta un minuto, vista previa y opción de quitar antes de enviar.
- API: el mensaje y el adjunto se guardan juntos. Los archivos tienen un límite de 750 KB, quedan en Postgres y se entregan sin caché exclusivamente a los participantes autenticados.
- Validación simulada: formatos válidos e inválidos, adjunto sin texto, lectura de ambos participantes y rechazo de una tercera cuenta. Micrófono y entrega entre cuentas reales pendientes.

## 2026-12-04 — Seguimiento de publicaciones en Marketplace
- Respaldos verificados: backup/pre-seguimiento-marketplace-20261204-api y backup/pre-seguimiento-marketplace-20261204-web.
- Web (d1903701b026db8e1695c8585ea53c1175478729): corazón para seguir o dejar de seguir, filtro Seguimiento y avisos en la campana para cambios de precio, moneda y disponibilidad. Incluye anuncios retirados.
- API: guarda el seguimiento por cuenta y registra cambios junto a la edición o eliminación de la publicación. Las notificaciones se consultan desde la fecha de seguimiento, hasta 30 días atrás.
- Pruebas simuladas: seguir, dejar de seguir, aislar avisos por cuenta, cambios de precio y estado. Prueba real entre comprador y vendedor pendiente.

## 2026-12-04 — Tarjetas uniformes de Ejemplares
- Respaldos verificados: backup/pre-tarjetas-ejemplares-20261204-main y backup/pre-tarjetas-ejemplares-20261204-web.
- Web (93333461293724f6f460ef72be0c0f6c105161be): cuadrícula de altura uniforme, miniaturas 4:3 con recorte centrado, apertura de foto completa, marcador Sin foto y jerarquía visual por placa. Se conservan acciones de la ficha, edición, eliminación, QR y galería.
- Sintaxis y plantillas de imágenes horizontales, verticales y ausentes comprobadas. Revisión visual autenticada pendiente.

## 2026-12-04 — Fotos completas en las tarjetas de Ejemplares
- Respaldos verificados: backup/pre-fotos-completas-20261204-main y backup/pre-fotos-completas-20261204-web.
- Web (c3c48c950322b3bec41354039cf44882cfa52263): mantiene el marco uniforme 4:3, muestra la foto sin recorte y recupera el logo de CryApp en ejemplares sin foto o con una imagen que no carga.
- Sintaxis y reglas de encuadre comprobadas. Prueba visual con sesión pendiente.

## 2026-12-04 — Logo ampliado en tarjetas sin foto
- Web (17ff5d3961f3b25fa8181acfdfe44e2dfca771c8). Respaldos verificados: backup/pre-logo-marco-20261204-main y backup/pre-logo-marco-20261204-web.
- El logo aprovecha todo el marco sin recorte. «Sin foto» queda como etiqueta superpuesta. Se verificó la regla CSS de tamaño y encuadre.

## 2026-12-04 — Botones de fotografía y bloque Excel
- Web (dac20c3d47a956b6edb31d2dd92ef84805ebe4c9). Respaldos verificados: backup/pre-botones-foto-20261204-main y backup/pre-botones-foto-20261204-web.
- Se oculta temporalmente el registro por Excel mediante CSS. Cámara y galería ganan tamaño, degradado rojo y dorado, resplandor y distribución a una columna en móvil.
- Selectores contrastados con el formulario existente. Revisión visual autenticada pendiente.

## 2026-12-04 — Diseño del formulario de Ejemplares
- Web (688d0e1672ac64f21789e4dbd1448990fdb9413e). Respaldos verificados: backup/pre-diseno-formulario-20261204-main y backup/pre-diseno-formulario-20261204-web.
- Vista previa de foto y datos en columnas para escritorio. En móvil aparecen apilados. Campos agrupados en identidad, características y linaje; cámara y galería conservan su énfasis visual.
- Sintaxis JavaScript verificada. Revisión visual autenticada pendiente.

## 2026-12-04 — Verificación previa de solicitudes
- Regla en AGENTS.md de main y railway-frontend: revisar código, bitácora y versión desplegada cuando corresponda antes de editar. Confirmar lo que ya existe y completar solo lo pendiente.
- Respaldos verificados: backup/pre-regla-verificacion-20261204-main y backup/pre-regla-verificacion-20261204-web. Cambio de documentación.

## 2026-12-04 — Dashboard visual
- Web (ac8dd46cec94a218502817bedbaa9c1f7a3da22d). Respaldos verificados: backup/pre-diseno-dashboard-20261204-main y backup/pre-diseno-dashboard-20261204-web.
- Se verificaron el Dashboard anterior, la bitácora y la versión publicada. Se conservaron contadores, historial y gráfica; se reemplazó el carrusel grande por seis fichas recientes en cuadrícula compacta y se ajustó la jerarquía visual.
- Pruebas simuladas: orden por fecha, máximo de fichas, apertura, error de carga y presencia de indicadores existentes.

## 2026-12-04 — Reversión del último rediseño del Dashboard
- Web (ab72bdc7cfce18147418a7550bae7d4a365cb092). Respaldos verificados: backup/pre-reversion-dashboard-20261204-main y backup/pre-reversion-dashboard-20261204-web.
- Se restauraron únicamente los tres archivos del rediseño, con sus versiones verificadas del respaldo anterior. Se mantienen las funciones y cambios previos de Ejemplares y el resto de CryApp.

## 2026-12-04 — Portada con ejemplar destacado
- Web (a4cbd03f470e688a2ea260c5053943369ae034cc). Respaldos verificados: backup/pre-portada-dashboard-20261204-main y backup/pre-portada-dashboard-20261204-web.
- Solo Dashboard: foto completa y ficha destacada, indicadores autorizados por el plan y tres tarjetas recientes que cambian la portada al seleccionarlas. Se conservan gráfica, resumen e historial existentes.
- Sintaxis y representación del ejemplar, logo de respaldo, apertura de ficha, selección y estado de error verificadas con datos simulados. Revisión visual autenticada pendiente.

## 2026-12-04 — Notas del criadero en el Dashboard
- Respaldos verificados: backup/pre-notas-dashboard-20261204-main y backup/pre-notas-dashboard-20261204-web.
- Web (841247cbd0d2353df09bed7148a01de3e0022519): añade tarjetas privadas con avatar, categoría, fecha, texto y hasta tres fotos. La portada muestra victorias, derrotas y empates del criadero cuando el plan ya permite consultar esas cifras. La galería usa fotos de fichas.
- API: guarda las notas en el almacén existente y limita lectura y eliminación al propietario.
- Sintaxis y pruebas simuladas de imágenes y separación por cuenta verificadas. Revisión visual autenticada pendiente.

## 2026-12-04 — Encuadre de fotos del Dashboard
- Respaldos verificados: backup/pre-encuadre-fotos-20261204-main y backup/pre-encuadre-fotos-20261204-web.
- Web (82870cc447bbfac124ca115e117f44fbad8f362d): el registro y edición permiten previsualizar y ajustar un encuadre cuadrado para la portada, sin modificar el área visible de la foto en la ficha. Se incorpora también el commit pendiente de Notas del criadero.
- API: guarda la posición de encuadre por ejemplar. Las fotos nuevas y su encuadre se actualizan juntos; las anteriores sin encuadre conservan su presentación.
- Sintaxis y validación de coordenadas comprobadas. Revisión visual autenticada pendiente.
