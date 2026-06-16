# Roadmap del parser de Caliente

## Objetivo del subproyecto

Construir un colector confiable para obtener momios actuales publicados en Caliente, normalizarlos y dejar una base lista para snapshots históricos, comparación de cambios y futuros modelos de predicción.

El parser principal actual es:

```text
src/direct/caliente-category-parser.mjs
```

Se ejecuta con navegador visible porque Cloudflare bloqueó el modo headless:

```bash
HEADLESS=false node --env-file=.env \
  src/direct/caliente-category-parser.mjs \
  --category "LIGA MX"
```

---

# Estado actual

## Categorías probadas

### Liga MX

Funciona.

```bash
HEADLESS=false node --env-file=.env \
  src/direct/caliente-category-parser.mjs \
  --category "LIGA MX"
```

Resultado validado:

```text
Events: 9
Markets: 9
Selections: 27
Flat rows: 27
```

Mercado detectado:

```text
MATCH_RESULT_1X2
```

Estructura:

```text
Local / Empate / Visitante
```

---

### Mundial 2026 – Partidos

Funciona.

```bash
HEADLESS=false node --env-file=.env \
  src/direct/caliente-category-parser.mjs \
  --category "MUNDIAL 2026 – PARTIDOS"
```

Resultado validado:

```text
Events: 69
Markets: 69
Selections: 207
```

Mercado detectado:

```text
MATCH_RESULT_1X2
```

---

### MLB

Funciona.

```bash
HEADLESS=false node --env-file=.env \
  src/direct/caliente-category-parser.mjs \
  --category "MLB"
```

Resultado validado:

```text
Events: 24
Markets: 72
Selections: 144
```

Mercados detectados:

```text
MONEYLINE
RUN_LINE
TOTAL_RUNS
```

También se capturan pitchers.

---

### Mundial 2026

Funciona como caso especial.

```bash
HEADLESS=false node --env-file=.env \
  src/direct/caliente-category-parser.mjs \
  --category "MUNDIAL 2026"
```

Resultado validado:

```text
Groups: 12
Group teams: 48
Champion selections: 48
Flat rows: 96
```

Pestañas soportadas:

```text
Grupos
Campeón
```

Mercados detectados:

```text
GROUP_WINNER
TOURNAMENT_WINNER
```

---

# Outputs actuales

## Categorías estándar

Ejemplo Liga MX:

```text
output/caliente-category-liga-mx-events.json
output/caliente-category-liga-mx-flat.json
output/caliente-category-liga-mx.png
```

Ejemplo MLB:

```text
output/caliente-category-mlb-events.json
output/caliente-category-mlb-flat.json
output/caliente-category-mlb.png
```

## Mundial 2026

```text
output/caliente-category-mundial-2026.json
output/caliente-category-mundial-2026-flat.json
output/caliente-category-mundial-2026.png
```

---

# Flujo actual del parser

```mermaid
flowchart TD
    A[Ejecutar parser con --category] --> B[Abrir Caliente con Playwright]
    B --> C[Esperar renderizado]
    C --> D[Listar categorías expandibles]
    D --> E[Buscar categoría solicitada]
    E --> F[Expandir si está colapsada]
    F --> G{¿Es MUNDIAL 2026?}
    G -- No --> H[Parsear categoría estándar]
    G -- Sí --> I[Parsear pestaña Grupos]
    I --> J[Parsear pestaña Campeón]
    H --> K[Normalizar eventos, mercados y selecciones]
    J --> L[Normalizar grupos y campeón]
    K --> M[Generar JSON agrupado]
    K --> N[Generar JSON plano]
    L --> O[Generar JSON especial agrupado]
    L --> P[Generar JSON plano]
```

---

# Pendientes próximos

## 1. Modularizar el parser

El archivo principal ya es largo y mezcla demasiadas responsabilidades.

Estructura propuesta:

```text
src/
  direct/
    caliente-category-parser.mjs

    caliente/
      constants.mjs
      cli.mjs
      browser.mjs
      categories.mjs
      dates.mjs
      flatten.mjs
      output.mjs
      standard-parser.mjs
      world-cup-parser.mjs
```

### Orden recomendado

```text
1. Crear backup del parser actual
2. Crear carpeta src/direct/caliente/
3. Mover constants
4. Mover cli
5. Mover dates
6. Mover flatten
7. Probar regresiones
8. Mover categories
9. Probar regresiones
10. Mover standard-parser
11. Mover world-cup-parser
12. Probar regresiones
13. Mover output
14. Simplificar entrypoint
15. Probar regresiones finales
```

Backup recomendado:

```bash
cp src/direct/caliente-category-parser.mjs \
  src/archive/caliente-category-parser.pre-refactor.mjs
```

### Regresiones mínimas después de cada fase

```bash
HEADLESS=false node --env-file=.env \
  src/direct/caliente-category-parser.mjs \
  --category "LIGA MX"
```

```bash
HEADLESS=false node --env-file=.env \
  src/direct/caliente-category-parser.mjs \
  --category "MLB"
```

```bash
HEADLESS=false node --env-file=.env \
  src/direct/caliente-category-parser.mjs \
  --category "MUNDIAL 2026"
```

---

## 2. Persistencia histórica local

Agregar un archivo acumulativo:

```text
data/caliente-odds-history.jsonl
```

Cada ejecución debe anexar nuevas filas planas sin sobrescribir capturas previas.

Objetivo:

```text
Necaxa
captura 1: -125
captura 2: -118
captura 3: -120
```

Validar:

```text
capturedAt cambia
eventId permanece estable
marketId permanece estable
selectionId permanece estable
americanOdds puede cambiar
```

---

## 3. Snapshots repetidos

Ejecutar el parser varias veces con minutos de diferencia y comparar:

```text
snapshot A
snapshot B
snapshot C
```

Preguntas a responder:

```text
¿Cambian los momios?
¿Cambian los IDs?
¿Aparecen o desaparecen eventos?
¿Se duplican filas?
```

---

## 4. Automatización

Limitación actual:

```text
HEADLESS=false
```

Cloudflare bloqueó Playwright headless.

Opciones a evaluar:

```text
ejecución manual para POC
navegador persistente visible
proveedor autorizado
API agregadora
```

No intentar evadir Cloudflare.

---

## 5. Validar The Odds API con deporte activo

La integración existe, pero Liga MX devolvió cero eventos.

Probar MLB:

```text
Caliente MLB
vs
The Odds API MLB
```

Objetivo:

```text
comparar cobertura
comparar eventos
comparar mercados
comparar bookmakers
evaluar si evita scraping
```

Archivo actual:

```text
src/aggregators/the-odds-api.mjs
```

---

## 6. Retomar Codere

Archivo actual:

```text
src/direct/debug/codere-discovery.mjs
```

Objetivo mínimo:

```text
obtener Liga MX
extraer mercado principal
normalizar local / empate / visitante
guardar JSON agrupado y plano
```

No intentar cubrir todo Codere de inicio.

---

# Archivos actuales importantes

## Mantener

```text
src/direct/caliente-category-parser.mjs
src/direct/debug/caliente-dom-discovery.mjs
src/direct/debug/caliente-category-tabs-discovery.mjs
src/direct/debug/codere-discovery.mjs
src/aggregators/the-odds-api.mjs
src/common.mjs
```

## Archivados o experimentales

```text
src/archive/caliente-parser-expanded.mjs
src/archive/caliente-parser.mjs
src/archive/caliente-parser.old.mjs
src/archive/caliente-parser.stable.mjs
src/archive/caliente-parser.test.mjs
src/archive/caliente.mjs
```

---

# Definición de éxito del sub-POC

Considerar terminado el sub-POC de Caliente cuando:

```text
1. El parser esté modularizado
2. Liga MX siga funcionando
3. MLB siga funcionando
4. Mundial 2026 – Partidos siga funcionando
5. Mundial 2026 grupos y campeón sigan funcionando
6. Se puedan generar snapshots repetidos
7. Se pueda guardar histórico local JSONL
8. Se documenten limitaciones de automatización
```

---

# Próximo paso cuando se retome

Comenzar por:

```text
Persistencia histórica JSONL
```

o, si se quiere limpiar primero la base:

```text
Modularización incremental del parser
```
