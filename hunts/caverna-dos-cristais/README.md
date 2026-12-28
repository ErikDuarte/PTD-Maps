# Caverna dos Cristais & Fósseis (PEDRA / TERRA Fácil) (`caverna-dos-cristais`)

Cenário 3D jogável para o **PTD (Pokémon Tower Defense)** em câmera ortográfica fixa (`1672 × 940`), seguindo o contrato oficial de coordenadas e materiais estilizados (Three.js `0.170.0`).

## Arquivos da Hunt

- `scene.glb` — Cenário 3D em **glTF 2.0 binário** (`1335.4 KB`), materiais PBR padrão sem dependências externas, Draco ou KTX2. Grupos preservados: `Ground, Roads, Vegetation, Props, Animated`.
- `hunt.json` — Geometria oficial da trilha e posições de defesa (`22` lane, `28` front, `7` rear).
- `tatico.svg` — Planta tática esquemática (`1672 × 940`) com marcação da **Área Livre do Treinador (TFT)** no canto superior direito.
- `preview.html` — Visualizador local interativo (abre o previewer compartilhado em `../_shared/preview.html` com suporte a camada tática, alcances, simulação de onda e validação do `scene.glb`).
- `clean.png` / `tactical.png` — Capturas `1672 × 940` geradas diretamente a partir do `scene.glb` reaberto via `GLTFLoader`.

## Métricas Reais (GLB Reaberto)

| Métrica | Valor Medido |
| :--- | :--- |
| Versão Three.js | `0.170.0` (vendored localmente em `../_shared/vendor/`) |
| Semente procedural | `202671` |
| Tamanho de `scene.glb` | `1335.4 KB` |
| Triângulos | `15,244` |
| Draw calls (meshes) | `315` |
| Erro máx. reprojeção 3D→2D | `0 px` |
| Grupos hierárquicos | `Ground, Roads, Vegetation, Props, Animated` |
| Área Livre do Treinador (TFT) | `x: 1310..1655, y: 18..230` (0 conflitos) |

## Como Visualizar ou Reexportar Localmente

Na raiz da pasta `hunts/`, inicie um servidor HTTP local:

```bash
python3 -m http.server 8080
```

- Visualizador interativo: `http://localhost:8080/caverna-dos-cristais/preview.html`
- Exportador / validador GLB: `http://localhost:8080/_shared/export.html?folder=caverna-dos-cristais`

## Observações & Limitações

- Todos os modelos 3D e materiais são originais (geometria procedural Three.js `MeshStandardMaterial`), sem texturas externas nem personagens embutidos.
- Animações de cena (vento, bolhas, pás, lava) estão intencionalmente reservadas para uma fase posterior, com o grupo `Animated` já preparado na hierarquia.
