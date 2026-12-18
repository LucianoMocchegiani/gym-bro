# Reportes

Pantalla Admin: **Reportes** (`/dashboard/reportes`).

Muestra ingresos y devoluciones por rango de fechas (zona Buenos Aires), más un snapshot de socios y contratos. El default del panel es el mes calendario. Con permiso de gastos muestra también los gastos del período y el resultado (ingresos − devoluciones − gastos); detalle en topic `gastos`.

El panel tiene una **Comparativa** gráfica con la evolución de los ingresos por día, semana, mes o año: las barras comparan períodos de un vistazo y cada barra muestra sus montos. La serie sale de la misma fuente que los totales, así que la suma de las barras coincide con el total del período.

El asistente resume un período o pide la serie (`get_reports_series` con `granularity` day, week, month o year) para comparar semanas, meses o años en una sola consulta. La semana va de lunes a domingo. **No cobra**.

Hace falta permiso de reportes.
