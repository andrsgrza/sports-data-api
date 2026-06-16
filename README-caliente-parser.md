# Parser de momios de Caliente

## Objetivo

Este documento explica cómo funciona el parser de Caliente implementado en:

```text
src/direct/caliente-category-parser.mjs
```

La meta del parser es transformar la información visual que aparece en la página de apuestas deportivas de Caliente en datos estructurados que podamos:

- revisar fácilmente;
- guardar como snapshots históricos;
- comparar entre capturas;
- utilizar después para calcular probabilidades implícitas;
- cruzar con predicciones propias;
- y detectar apuestas potencialmente interesantes.

El parser **no** usa una API pública de Caliente. Abre la página con un navegador controlado por Playwright, espera a que el contenido se renderice y lee el DOM que ve un usuario.

---

# 1. Idea general

```mermaid
flowchart TD
    A[Ejecutamos el comando con una categoría] --> B[Playwright abre sports.caliente.mx]
    B --> C[Esperamos a que la página cargue]
    C --> D[Detectamos bloques expandibles]
    D --> E[Buscamos la categoría solicitada]
    E --> F{¿Está colapsada?}
    F -- Sí --> G[Hacemos clic para expandirla]
    F -- No --> H[Usamos la sección ya visible]
    G --> I[Leemos el DOM de la sección]
    H --> I
    I --> J{¿Es Mundial 2026?}
    J -- No --> K[Parser estándar]
    J -- Sí --> L[Parser especial con pestañas]
    K --> M[Generamos JSON agrupado]
    L --> M
    M --> N[Generamos JSON plano]
    N --> O[Guardamos captura de pantalla]
```

---

# 2. Cómo ejecutar el parser

## Listar categorías disponibles

```bash
HEADLESS=false node --env-file=.env \
  src/direct/caliente-category-parser.mjs \
  --list-categories
```

Salida esperada:

```text
Available categories:

  - En vivo (87) [expanded]
  - Mundial 2026 – Partidos [expanded]
  - Mundial 2026 [expanded]
  - Liga MX [expanded]
  - MLB [expanded]
  - NBA [expanded]
```

## Parsear Liga MX

```bash
HEADLESS=false node --env-file=.env \
  src/direct/caliente-category-parser.mjs \
  --category "LIGA MX"
```

## Parsear MLB

```bash
HEADLESS=false node --env-file=.env \
  src/direct/caliente-category-parser.mjs \
  --category "MLB"
```

## Parsear partidos del Mundial 2026

```bash
HEADLESS=false node --env-file=.env \
  src/direct/caliente-category-parser.mjs \
  --category "MUNDIAL 2026 – PARTIDOS"
```

## Parsear grupos y campeón del Mundial 2026

```bash
HEADLESS=false node --env-file=.env \
  src/direct/caliente-category-parser.mjs \
  --category "MUNDIAL 2026"
```

> Usamos `HEADLESS=false` porque Cloudflare bloqueó la navegación automatizada cuando Playwright corría sin navegador visible.

---

# 3. Qué forma tiene la página

La página principal de Caliente no es una lista plana. Está organizada en bloques expandibles.

```text
Página principal de deportes
│
├── En vivo
├── Mundial 2026 – Partidos
├── Mundial 2026
├── Liga MX
├── MLB
├── NBA
└── otras categorías
```

Cada categoría se representa en el DOM con una estructura parecida a:

```html
<div class="fragment expander">
  <h4 class="expander-button">
    <span class="title-wrapper">Liga MX</span>
  </h4>

  <!-- Contenido de la categoría -->
</div>
```

El parser busca estas secciones con:

```js
document.querySelectorAll(".fragment.expander")
```

La función responsable es:

```js
async function getCategories()
```

Esta función devuelve información mínima para cada bloque:

```json
{
  "index": 3,
  "title": "Liga MX",
  "collapsed": false
}
```

---

# 4. Selección de categoría

El comando recibe una categoría por CLI:

```bash
--category "LIGA MX"
```

La función:

```js
async function findCategory(categoryName)
```

hace lo siguiente:

1. Normaliza mayúsculas, espacios y acentos.
2. Busca una coincidencia exacta.
3. Si no existe, permite una coincidencia parcial únicamente si no es ambigua.
4. Si hay más de una posible categoría, muestra un error y pide usar el título exacto.

Ejemplo:

```text
"liga mx" → "LIGA MX"
```

La normalización ocurre con:

```js
function normalizeText(value)
```

---

# 5. Expansión de categorías

Una categoría puede estar colapsada o expandida.

```text
Liga MX [collapsed]
Liga MX [expanded]
```

La función:

```js
async function expandCategory(categoryIndex)
```

verifica si la sección contiene la clase:

```text
expander-collapsed
```

Si está colapsada, hace clic sobre el encabezado:

```js
header.click();
```

Si ya estaba expandida, continúa sin modificar nada.

---

# 6. Dos tipos de parser

El script soporta dos familias de estructuras HTML.

```mermaid
flowchart LR
    A[Categoría solicitada] --> B{¿Título normalizado = MUNDIAL 2026?}
    B -- No --> C[parseStandardCategory]
    B -- Sí --> D[parseWorldCupCategory]
    C --> E[Liga MX, Mundial 2026 – Partidos, MLB, etc.]
    D --> F[Grupos y Campeón]
```

## A. Categorías estándar

Ejemplos:

```text
Liga MX
Mundial 2026 – Partidos
MLB
```

Estas categorías contienen eventos deportivos, mercados y selecciones.

```text
Categoría
└── Evento
    └── Mercado
        └── Selección apostable
            └── Momio
```

## B. Categoría especial: Mundial 2026

La sección:

```text
Mundial 2026
```

no contiene partidos normales. Tiene pestañas internas:

```text
Mundial 2026
├── Grupos
└── Campeón
```

Por eso se procesa con funciones separadas.

---

# 7. Parser estándar

La función principal es:

```js
async function parseStandardCategory(categoryTitle)
```

Esta función ejecuta código dentro de la página mediante:

```js
page.evaluate(...)
```

Así puede leer directamente el DOM renderizado.

## 7.1 Botones apostables

Cada opción seleccionable por el usuario está representada por un botón:

```html
<button
  name="add-to-slip"
  class="price seln-2834102686 mkt-878261669 ev-31785704"
>
  ...
</button>
```

El parser encuentra todos los botones relevantes con:

```js
section.querySelectorAll(
  'button[name="add-to-slip"][class*="seln-"]',
)
```

Cada clase contiene IDs internos:

| Clase | Significado |
|---|---|
| `ev-31785704` | ID del evento |
| `mkt-878261669` | ID del mercado |
| `seln-2834102686` | ID de la selección apostable |

La extracción se hace con:

```js
function extractNumericId(className, prefix)
```

---

# 8. Extracción de momios

Dentro de cada botón Caliente incluye tres formatos equivalentes:

```html
<span class="price frac">4/5</span>
<span class="price dec">1.80</span>
<span class="price us">-125</span>
```

El parser guarda los tres:

```js
fractionalOdds: cleanText(
  button.querySelector(".price.frac")?.textContent,
),

decimalOdds: cleanText(
  button.querySelector(".price.dec")?.textContent,
),

americanOdds: cleanText(
  button.querySelector(".price.us")?.textContent,
),
```

| Campo | Ejemplo | Uso principal |
|---|---:|---|
| `fractionalOdds` | `4/5` | Presentación tradicional |
| `decimalOdds` | `1.80` | Cálculos matemáticos |
| `americanOdds` | `-125` | Presentación común en México |

Para cálculos de probabilidad implícita y valor esperado conviene usar principalmente `decimalOdds`.

---

# 9. Ejemplo completo: Liga MX

En la página vemos una fila:

```text
16 Jul 19:00

Necaxa    -125
Empate    +260
Atlante   +275
```

En el DOM existen tres botones: uno por selección.

El parser primero obtiene tres registros separados:

```json
[
  {
    "eventId": 31785704,
    "marketId": 878261669,
    "selectionId": 2834102686,
    "selection": "Necaxa",
    "americanOdds": "-125"
  },
  {
    "eventId": 31785704,
    "marketId": 878261669,
    "selectionId": 2834102685,
    "selection": "Empate",
    "americanOdds": "+260"
  },
  {
    "eventId": 31785704,
    "marketId": 878261669,
    "selectionId": 2834102670,
    "selection": "Atlante",
    "americanOdds": "+275"
  }
]
```

Después los agrupa así:

```text
eventId
└── marketId
    └── selections
```

La salida agrupada queda:

```json
{
  "eventId": 31785704,
  "event": "Necaxa vs Atlante",
  "startDateTime": "2026-07-16T19:00:00-06:00",
  "markets": [
    {
      "marketId": 878261669,
      "marketCode": "MATCH_RESULT_1X2",
      "marketName": "Resultado del partido",
      "selections": [
        {
          "selection": "Necaxa",
          "americanOdds": "-125"
        },
        {
          "selection": "Empate",
          "americanOdds": "+260"
        },
        {
          "selection": "Atlante",
          "americanOdds": "+275"
        }
      ]
    }
  ]
}
```

## Inferencia del mercado de fútbol

El parser deduce que es un mercado 1X2 cuando encuentra:

```text
3 selecciones
+
una selección llamada Empate
```

La regla está en:

```js
function mapMarketCode(rawMarketCode, selections)
```

```js
if (selections.length === 3 && hasDraw) {
  return "MATCH_RESULT_1X2";
}
```

---

# 10. Fecha y hora del evento

Caliente separa fecha y hora:

```html
<div class="ev ev-31785704" data-ev_id="31785704">
  <span class="time">19:00</span>
  <span class="date">16 Jul</span>
</div>
```

El parser encuentra el nodo mediante:

```js
function findEventNode(section, eventId) {
  return section.querySelector(`[data-ev_id="${eventId}"]`);
}
```

Luego obtiene:

```js
extractStartDate(section, eventId)
extractStartTime(section, eventId)
```

Finalmente convierte:

```text
16 Jul
19:00
```

en:

```text
2026-07-16T19:00:00-06:00
```

mediante:

```js
function buildStartDateTime(startDate, startTime, capturedAt)
```

La función también contempla partidos publicados para enero del siguiente año cuando la captura ocurre cerca del cierre del año actual.

---

# 11. Ejemplo: MLB

MLB tiene una forma distinta.

En lugar de un solo mercado 1X2, cada partido suele mostrar varios mercados:

```text
Miami Marlins vs Pittsburgh Pirates

A Ganar
Miami Marlins         +125
Pittsburgh Pirates    -150

Hándicap
Miami Marlins +1.5    -167
Pittsburgh -1.5       +137

Totales
O 8.5                 -112
U 8.5                 -106
```

Caliente incluye códigos internos en el DOM:

| Código HTML | Código normalizado | Nombre legible |
|---|---|---|
| `HHTT` | `MONEYLINE` | A Ganar |
| `FHOT` | `RUN_LINE` | Hándicap |
| `FTPO` | `TOTAL_RUNS` | Totales |

El mapeo está definido en:

```js
const directMappings = {
  HHTT: "MONEYLINE",
  FHOT: "RUN_LINE",
  FTPO: "TOTAL_RUNS",
};
```

## Nombres de equipos y pitchers

En MLB el nombre del equipo no siempre está dentro del botón del momio. Por eso se extrae desde la fila de tabla:

```js
row?.querySelector(".event-name .team-name a")
```

El pitcher se extrae con:

```js
row?.querySelector(".event-name .pitcher")
```

Ejemplo de salida:

```json
{
  "event": "Miami Marlins vs Pittsburgh Pirates",
  "teams": [
    "Miami Marlins",
    "Pittsburgh Pirates"
  ],
  "markets": [
    {
      "marketCode": "MONEYLINE",
      "marketName": "A Ganar"
    },
    {
      "marketCode": "RUN_LINE",
      "marketName": "Hándicap"
    },
    {
      "marketCode": "TOTAL_RUNS",
      "marketName": "Totales"
    }
  ]
}
```

---

# 12. Categoría especial: Mundial 2026

La sección:

```text
Mundial 2026
```

no muestra partidos normales. Tiene pestañas internas:

```html
<button class="standings-tab" data-tab-id="tab_groups">
  Grupos
</button>

<button class="standings-tab" data-tab-id="tab_t0">
  Campeón
</button>
```

El parser cambia entre ellas con:

```js
async function clickStandingsTab(categoryIndex, tabId)
```

La función espera explícitamente que:

1. el botón tenga clase `active`;
2. el contenido correspondiente deje de tener clase `hidden`.

```js
return (
  activeTab?.getAttribute("data-tab-id") === tabId &&
  activeContent &&
  !activeContent.classList.contains("hidden")
);
```

---

# 13. Pestaña Grupos

La función responsable es:

```js
async function parseWorldCupGroups(categoryIndex)
```

Cada tabla representa un grupo:

```text
Grupo A
Grupo B
...
Grupo L
```

Cada fila contiene:

```text
posición
equipo
PJ
G
E
P
GF
GA
DG
Pts
momio para ganar el grupo
```

Ejemplo:

```json
{
  "group": "Grupo A",
  "teams": [
    {
      "position": 1,
      "team": "México",
      "played": 1,
      "wins": 1,
      "draws": 0,
      "losses": 0,
      "goalsFor": 2,
      "goalsAgainst": 0,
      "goalDifference": 2,
      "points": 3,
      "odds": {
        "americanOdds": "-188"
      }
    }
  ]
}
```

---

# 14. Pestaña Campeón

La función responsable es:

```js
async function parseWorldCupChampion(categoryIndex)
```

Cada fila representa una selección nacional con momio para ganar el torneo completo.

Ejemplo:

```json
{
  "position": 6,
  "team": "Argentina",
  "americanOdds": "+900"
}
```

La combinación de ambas pestañas ocurre en:

```js
async function parseWorldCupCategory(category)
```

La salida agrupada queda:

```json
{
  "bookmaker": "Caliente",
  "category": "Mundial 2026",
  "tabs": {
    "groups": {
      "marketCode": "GROUP_WINNER",
      "groups": []
    },
    "champion": {
      "marketCode": "TOURNAMENT_WINNER",
      "selections": []
    }
  }
}
```

---

# 15. Salidas generadas

El parser genera dos tipos de archivo.

## A. Salida agrupada

Pensada para lectura humana, frontend y APIs.

Liga MX:

```text
output/caliente-category-liga-mx-events.json
```

Mundial 2026:

```text
output/caliente-category-mundial-2026.json
```

Forma conceptual:

```text
Evento
└── Mercados
    └── Selecciones
```

## B. Salida plana

Pensada para persistencia, snapshots e históricos.

Liga MX:

```text
output/caliente-category-liga-mx-flat.json
```

Mundial 2026:

```text
output/caliente-category-mundial-2026-flat.json
```

Cada fila representa una opción apostable individual:

```json
{
  "bookmaker": "Caliente",
  "category": "Liga MX",
  "capturedAt": "2026-06-12T21:44:41.121Z",
  "eventId": 31785704,
  "event": "Necaxa vs Atlante",
  "startDateTime": "2026-07-16T19:00:00-06:00",
  "marketId": 878261669,
  "marketCode": "MATCH_RESULT_1X2",
  "selectionId": 2834102686,
  "selection": "Necaxa",
  "decimalOdds": "1.80",
  "americanOdds": "-125"
}
```

La conversión ocurre con:

```js
flattenStandardEvents(events)
flattenWorldCup(worldCup)
```

---

# 16. Flujo completo del parser estándar

```mermaid
flowchart TD
    A[CLI: --category LIGA MX] --> B[getCategories]
    B --> C[findCategory]
    C --> D[expandCategory]
    D --> E[parseStandardCategory]
    E --> F[Buscar botones name=add-to-slip]
    F --> G[Extraer ev, mkt, seln]
    G --> H[Extraer momios frac, dec, us]
    H --> I[Extraer fecha y hora]
    I --> J[Normalizar mercado]
    J --> K[Agrupar por evento y mercado]
    K --> L[Agregar startDateTime ISO]
    L --> M[Guardar events.json]
    L --> N[flattenStandardEvents]
    N --> O[Guardar flat.json]
```

---

# 17. Flujo completo de Mundial 2026

```mermaid
flowchart TD
    A[CLI: --category MUNDIAL 2026] --> B[getCategories]
    B --> C[findCategory]
    C --> D[expandCategory]
    D --> E[parseWorldCupCategory]
    E --> F[clickStandingsTab tab_groups]
    F --> G[parseWorldCupGroups]
    E --> H[clickStandingsTab tab_t0]
    H --> I[parseWorldCupChampion]
    G --> J[Combinar resultados]
    I --> J
    J --> K[Guardar mundial-2026.json]
    J --> L[flattenWorldCup]
    L --> M[Guardar mundial-2026-flat.json]
```

---

# 18. Mapa de funciones

| Función | Responsabilidad |
|---|---|
| `getArgument()` | Lee argumentos CLI |
| `hasArgument()` | Detecta flags CLI |
| `normalizeText()` | Normaliza títulos para compararlos |
| `slugify()` | Genera nombres seguros para archivos |
| `buildStartDateTime()` | Convierte fecha visible a ISO |
| `flattenStandardEvents()` | Convierte eventos estándar en filas planas |
| `flattenWorldCup()` | Convierte mercados especiales del Mundial en filas planas |
| `getCategories()` | Lista bloques expandibles |
| `findCategory()` | Localiza la categoría solicitada |
| `expandCategory()` | Expande el bloque si está colapsado |
| `clickStandingsTab()` | Cambia pestañas del Mundial |
| `parseStandardCategory()` | Procesa Liga MX, Mundial 2026 – Partidos, MLB y categorías similares |
| `parseWorldCupGroups()` | Procesa standings y momios de ganador de grupo |
| `parseWorldCupChampion()` | Procesa momios de campeón del torneo |
| `parseWorldCupCategory()` | Une las dos pestañas del Mundial |

---

# 19. Categorías probadas

| Categoría | Estado | Resultado observado |
|---|---|---|
| Liga MX | Funciona | 9 eventos, 9 mercados, 27 selecciones |
| Mundial 2026 – Partidos | Funciona | 69 eventos, 69 mercados, 207 selecciones |
| MLB | Funciona | 24 eventos, 72 mercados, 144 selecciones |
| Mundial 2026 → Grupos | Funciona | 12 grupos, 48 equipos |
| Mundial 2026 → Campeón | Funciona | 48 selecciones |
| Salida agrupada | Funciona | JSON legible por evento |
| Salida plana | Funciona | JSON con una fila por selección |
| Modo headless | No funciona actualmente | Cloudflare bloquea la navegación |
| Persistencia histórica acumulativa | Pendiente | Aún no se agrega JSONL o base de datos |
| Automatización recurrente | Pendiente | Requiere definir estrategia estable |
| Codere | Pendiente | Discovery iniciado, parser no terminado |

---

# 20. Resumen mental

```text
Caliente visual
    ↓
Playwright abre la página
    ↓
Seleccionamos una categoría
    ↓
Leemos el DOM renderizado
    ↓
Extraemos IDs, nombres, fechas y momios
    ↓
Normalizamos mercados
    ↓
Agrupamos por evento
    ↓
Generamos JSON agrupado
    ↓
Generamos JSON plano
```

La idea central es simple:

> Convertimos una interfaz visual de apuestas en una estructura de datos consistente, aunque distintas categorías tengan HTML diferente.

---

# 21. Próximos pasos recomendados

1. Agregar persistencia histórica acumulativa en JSONL o base de datos.
2. Ejecutar snapshots repetidos para validar estabilidad de IDs.
3. Detectar cambios de momios entre capturas.
4. Probar una API agregadora con MLB para comparar cobertura.
5. Continuar el parser de Codere.
6. Evaluar una estrategia autorizada y estable para automatización recurrente.
