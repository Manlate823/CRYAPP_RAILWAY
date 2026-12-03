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
