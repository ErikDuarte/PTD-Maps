# PTD Maps

Projeto privado de cenários 3D do PTD. A primeira hunt é o [Bosque dos Insetos](hunts/bosque-dos-insetos/PROMPT.md), em Kanto.

## Começar no Antigravity

Abra o repositório como projeto remoto e envie a mensagem abaixo.

> Leia o GEMINI.md e o briefing do Bosque dos Insetos. Confira a geometria do hunt.json com a planta tática e crie a primeira prévia 3D interativa com a câmera especificada. Mostre as visões limpa e tática para minha aprovação antes de exportar.

## Referências do piloto

- [Folhaverde](hunts/bosque-dos-insetos/Folhaverde.png) orienta materiais, iluminação e proporções.
- [Planta tática](hunts/bosque-dos-insetos/tatico.svg) mostra as rotas e posições de defesa.
- [Geometria](hunts/bosque-dos-insetos/hunt.json) contém os dados de integração.

A pasta inicial contém as referências e o briefing. O modelo 3D e o visualizador serão criados durante o desenvolvimento.

## Catálogo de Hunts 3D Exportadas

Todas as hunts abaixo seguem o contrato oficial de câmera ortográfica (`1672 × 940`, Three.js `0.170.0`, erro máximo de reprojeção `0 px`), incluem **Área Livre do Treinador (TFT)** no canto superior direito (`x: 1310..1655, y: 18..230`) e entregam `scene.glb` (glTF 2.0 binário validado), `hunt.json`, `tatico.svg`, `preview.html`, `clean.png`, `tactical.png` e `README.md`.

| Hunt | Bioma & Dificuldade | Vagas (`lane`/`front`/`rear`) | `scene.glb` | Triângulos | Pasta |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Bosque do Mel & Casulos** | BUG — Fácil | 24 / 26 / 7 | 1.088 KB | 24.178 | [`hunts/clareira-dos-casulos`](hunts/clareira-dos-casulos/README.md) |
| **Santuário da Colmeia Ancestral** | BUG — Expert (3 rotas) | 24 / 19 / 5 | 1.400 KB | 25.756 | [`hunts/ninho-das-raizes`](hunts/ninho-das-raizes/README.md) |
| **Cânion Dourado** | TERRA — Fácil | 23 / 27 / 7 | 1.132 KB | 15.030 | [`hunts/canion-dourado`](hunts/canion-dourado/README.md) |
| **Praia dos Corais** | ÁGUA / Praia — Fácil | 21 / 26 / 7 | 1.253 KB | 13.764 | [`hunts/praia-dos-corais`](hunts/praia-dos-corais/README.md) |
| **Colina dos Ventos** | VOADOR / NORMAL — Fácil | 20 / 27 / 7 | 1.888 KB | 21.828 | [`hunts/colina-dos-ventos`](hunts/colina-dos-ventos/README.md) |
| **Jardim das Bagas & Flores** | PLANTA — Fácil | 22 / 28 / 7 | 2.265 KB | 25.964 | [`hunts/jardim-das-bagas`](hunts/jardim-das-bagas/README.md) |
| **Caverna dos Cristais & Fósseis** | PEDRA / TERRA — Fácil | 22 / 28 / 7 | 1.335 KB | 15.244 | [`hunts/caverna-dos-cristais`](hunts/caverna-dos-cristais/README.md) |
| **Pântano das Águas Venenosas** | VENENOSO — Fácil | 22 / 26 / 7 | 1.767 KB | 25.148 | [`hunts/pantano-toxico`](hunts/pantano-toxico/README.md) |
| **Prado da Lua & Fadas** | NORMAL / FADA — Fácil | 22 / 31 / 7 | 1.783 KB | 21.752 | [`hunts/prado-das-fadas`](hunts/prado-das-fadas/README.md) |
| **Caverna das Brasas & Lava** | FOGO — Fácil | 22 / 29 / 7 | 1.115 KB | 13.090 | [`hunts/caverna-de-fogo`](hunts/caverna-de-fogo/README.md) |

### Visualizar e Reexportar Localmente

```bash
cd hunts
python3 -m http.server 8080
```

- **Prévia interativa unificada**: `http://localhost:8080/_shared/preview.html`
- **Exportador / Validador GLB 2.0**: `http://localhost:8080/_shared/export.html`
- **Código-fonte editável (Three.js `0.170.0` vendored)**: [`hunts/_shared/`](hunts/_shared/)

