## 2026-12-11 — Genealogía móvil
- Certificado y árbol: controles de impresión visibles, diseño adaptable y desplazamiento táctil. CSS limitado a pantalla de hasta 800px; impresión y escritorio sin cambios.
- Respaldo: backup/pre-mobile-genealogy-20261211. Prueba en dispositivo pendiente.

## 2026-12-10 — Buscador profesional de ejemplares
- Búsqueda por placa/nombre, filtros por sexo y estado, orden por nombre/placa, contador y limpieza. Diseño adaptable grafito y dorado.
- Respaldo backup/pre-professional-bird-search-20261210. Sintaxis de función revisada; prueba visual pendiente.

## 2026-12-10 — Impresión del árbol genealógico
- Rama railway-frontend; respaldo backup/pre-familytree-print-20261210, CSS y JS verificados.
- Reglas de impresión independientes, eliminación de recortes y escala automática según tamaño del árbol. Sin cambios al certificado.
- Revisión de código; prueba visual pendiente.

## 2026-12-10 — Compactar impresión de pedigrí
- Rama railway-frontend; respaldo backup/pre-pedigree-onepage-20261210, CSS verificado.
- Reducir altura, tipografía y espacios de impresión para incluir marcación en una hoja A4 horizontal. Prueba visual pendiente.

## 2026-12-10 — Impresión de pedigrí
- Rama railway-frontend; respaldo backup/pre-pedigree-print-20261210 (CSS verificado).
- Aislamiento del certificado, eliminación de recortes de contenedores y formato horizontal A4; identificación de pollitos visible.
- Revisión de reglas CSS; prueba de impresión real pendiente.

## 2026-12-10 — Certificado de pedigrí

- Rama `railway-frontend`; respaldo `backup/pre-pedigree-20261210-web`, contenido de app.js verificado.
- Construcción de padres y abuelos por identificadores registrados; protección ante ciclos y referencias ausentes. Sin cambios de base de datos.
- Pruebas sintéticas: seis familiares, ejemplar inexistente, referencia ausente y ciclo. Validación en navegador y producción pendiente.
- Commit: 44b9ed3e409d4af3f494ee3b65390474e52aa9cf.

## 2026-12-09 — Linaje: filtro Recría

- Padre: machos en Recría; Madre: hembras en Recría. Se conserva la selección genealógica existente.
- Commit: ad97f3d67b9f034117fde698e6576b7d5c421282.

## 2026-12-06 — Ejemplares elegibles en Eventos
- Rama `railway-frontend`. Respaldo verificado `backup/pre-filtro-eventos-20261206` en `fd2d143a472cce67c691274bc5377f2a35ab261d`.
- El formulario de Eventos solo ofrece machos activos. Si no hay opciones, muestra un aviso y deshabilita Guardar. El historial sigue consultando todos los ejemplares.
- Pruebas locales de sintaxis y representación del formulario con datos simulados.

## 2026-12-06 — Estado del ave
- Rama `railway-frontend`. Respaldo verificado `backup/pre-estado-ave-20261206-web` en `db6fdc74212c9348c2c95515cbc8c2944d53ff05`.
- El alta y la edición ofrecen Activo, Vendido, Recría, Fallecido y Descarte. El estado se muestra en la tarjeta y la ficha, y se guarda en el campo existente de la API.
- Activo es el valor inicial. Editar otros campos conserva el estado anterior, incluidos valores heredados. Se actualizó la versión del script servido al navegador.
- Pruebas locales de sintaxis, formulario y guardado con API simulada.

# 2026-12-04 — Registro de ejemplares
- Corregida la etiqueta de fotografía que se extendía verticalmente y oscurecía el logotipo. Sin cambios en archivos de fotos ni backend.

# 2026-12-04 — Color original de cinta

- Restaurar fondo rojo oscuro y negro, sin separador final ni palabra CryApp.

# 2026-12-04 — Cinta transparente

- Lema animado sin palabra CryApp, fondo ni bordes; transparencia mediante CSS.

# 2026-12-04 — Cinta dinámica corporativa

- Cinta animada entre bienvenida y ejemplar destacado, lema dorado, pausa al pasar el cursor y soporte de movimiento reducido.

# 2026-12-04 — Accesos rápidos sin duplicados

- Ocultar botones duplicados de la tarjeta del ejemplar destacado; conservar accesos y handlers de bienvenida.

# 2026-12-04 — Fotos completas en galería

- Ajuste contain para mostrar fotografías completas sin recortar ni deformar; fondo oscuro en espacios libres.

# 2026-12-04 — Bienvenida y galería dinámica

- Tarjeta de bienvenida con datos de sesión y criadero, accesos rápidos y galería de fotos que rota cada cinco segundos si hay más de tres. Pausa al interactuar; retrato fijo intacto.

# 2026-12-04 — Galería y métricas premium

- Encabezado horizontal, botón Ver todas, miniaturas doradas y métricas adaptables sin desbordamiento.

# 2026-12-04 — Ajuste de encuadre del retrato

- Retrato alineado al borde inferior e izquierdo de su columna, sin invadir la columna de contenido; menor saliente superior.

# 2026-12-04 — Retrato destacado del Dashboard

- Ampliación del retrato fijo, sobresaliendo por arriba de la tarjeta; ajuste adaptable a móviles. Sin cambios en API ni almacenamiento.

# 2026-12-04 — Imagen fija del Dashboard

- Imagen `fijo.png` desde el bucket existente mediante `/api/fotos/fijo.png`.
- Backend main: commit 4cf471c; frontend: 115df0f. Logo oficial intacto; fallback al logo si falla la carga.
- Verificación de producción pendiente al registrar este cambio.

# 2026-12-04 — Luxury emblema fijo
- Desactiva segmentación dinámica en portada y utiliza provisionalmente el logo existente. Pendiente incorporar el retrato aportado por el usuario.

# 2026-12-04 — Luxury iluminación
- Bordes metálicos degradados, reflejos rojos, indicadores luminosos y tarjetas compactas. Pendiente imagen fija y validación visual.

# 2026-12-04 — Dashboard Luxury
- Nueva distribución premium, indicadores separados, composición del plantel y próximos eventos con datos disponibles. Estilo negro, rojo y dorado. No se modificó navegación global. Pendiente validación visual.

# 2026-12-04 — PNG v5
- Exige rectángulo anatómico válido antes de segmentar y ajusta el PNG a los píxeles visibles. Si falla conserva la foto original. Sin cambios de diseño. Pendiente validación real; PNG temporal.

# 2026-12-04 — Dashboard v4
- CryAI devuelve rectángulo de cabeza y cuello; frontend Premium lo solicita antes de segmentar, conserva proporciones y usa recorte heurístico si falla. Pendiente prueba real y persistencia.

# 2026-12-04 — Dashboard v3
- Región de recorte reducida a 42% y centrada más arriba respecto al foco; sigue siendo heurística, no detección anatómica. Galería arriba, indicadores compactos y gráficas ampliadas. Pendiente prueba visual.

# 2026-12-04 — Dashboard: recorte experimental
- Segmentación en navegador con IMG.LY 1.7.0 desde CDN; PNG temporal en memoria, sin alterar originales. Recorte heurístico según foco; pendiente prueba real, persistencia y pedigrí. Fondo ilustrado y portada compacta. Dependencia externa y descarga de modelo requieren validación.

# 2026-12-04 — Dashboard (rama de revisión)
- Portada grafito, vino y dorado; galería integrada y bitácora inmediatamente debajo.
- Gráficas de líneas de registros mensuales reales en planes con acceso a eventos.
- Encuadre CSS sin deformación; respeta el foco guardado de la portada. No incluye detección automática de cabeza.
- Sin cambios en backend, base de datos ni otros módulos. Pendiente de pruebas visuales y despliegue.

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
