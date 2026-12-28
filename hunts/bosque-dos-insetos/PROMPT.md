# PTD | Direção de arte e construção de hunts 3D

Atue como designer de fases de tower defense e artista técnico de Three.js. Crie para o PTD uma cena 3D original, jogável em câmera fixa, começando pelo Bosque dos Insetos, em Kanto. Trabalhe em português. Quero aprovar o cenário visualmente antes de receber os arquivos de integração. O Codex fará a integração com o jogo existente.

## O que você recebeu

- Folhaverde.png mostra o jogo real. Use como referência de proporção, materiais, luz e câmera. Ignore a interface, as construções e os personagens.
- hunt.json é a geometria oficial do piloto. Preserve os números e a ordem dos elementos. Se o anexo não estiver acessível, peça o arquivo antes de desenhar.
- tatico.svg é uma planta esquemática. A largura desenhada das trilhas é uma referência visual. As linhas centrais e as vagas vêm do JSON.

## A experiência

O jogador monta uma defesa com até seis criaturas, arrastando cada uma para uma posição válida. Observa ondas simultâneas e reposiciona aliados com recarga individual de 15 segundos. A leitura das rotas precisa funcionar em poucos segundos, mesmo com muitas unidades, barras de vida e efeitos.

A referência estratégica é a leitura de fases de Arknights, especialmente o Stage Viewer da fase 1-7 (https://www.arknights.gg/stages/1-7). Estude como entrada, saída, bloqueio e alcance influenciam escolhas. Crie composição própria. O mapa de exploração do PTD usa a linguagem de diorama de Overcooked. Dentro da hunt a câmera fica fixa e todo o campo deve permanecer visível. Não inclua veículo, passeio livre, cidades ou seleção de fases.

## Direção visual

Imagine um bosque baixo de manhã, com luz quente incidindo pela esquerda, sombras suaves e curtas, cores sólidas e silhuetas de brinquedo. Use volumes geométricos simples, vegetação em grupos de tamanhos diferentes, grama verde viva, sombras verde-musgo e terra ocre clara. Bordas arredondadas ou chanfradas, poucos materiais foscos e detalhes grandes que sobrevivam à redução. Evite texturas fotográficas, ruído, excesso de flores, contornos pretos, perspectiva dramática e efeitos de lente.

Para o Bosque, dê personalidade a cada rota. Na superior, árvores de copa larga e casulos vazios pendurados nas bordas. Na inferior, clareiras, cogumelos e troncos caídos. Entre elas, uma faixa de relva livre com pequenos detalhes que conectem as duas áreas. Escolha um marco visual original, por exemplo um toco antigo com uma muda crescendo no centro. Posicione-o longe das vagas e confira a projeção da copa. Sugira vento suave nas folhas periféricas. Não force um rio ou lago. Não cubra a ação com partículas. O chão jogável deve ser plano e contínuo.

Mantenha as trilhas visualmente contínuas de uma ponta à outra, com largura inicial próxima de 92 px. Preserve contraste entre chão, margens e retaguarda. As vagas podem aparecer como pequenas clareiras ou variações discretas na grama. Nada de círculos permanentes, grades, setas pintadas, nomes, HUD ou ícones gravados no terreno. Use apenas objetos e materiais originais. Não extraia modelos de outros jogos nem inclua personagens na exportação.

## Regras táticas do piloto

As duas trilhas começam à esquerda e seguem até duas saídas distintas à direita. Não as una. Preserve todas as curvas. O jogador precisa decidir como dividir a equipe, onde segurar corredores e quando aproveitar a cobertura de duas rotas. Não transforme a área central em uma barreira visual.

| Campo no JSON | Uso | Alcance atual em pixels | Bloqueio |
| --- | --- | --- | --- |
| lane | Defender na trilha | 138 | 3 |
| front | Fighter na margem ou Defender | 230 ou 138 | 1 ou 3 |
| rear | Attacker na retaguarda | 368 | 0 |

A retaguarda é uma classificação do terreno. Não exija outro aliado já posicionado. O piloto tem 30 vagas de trilha, 29 de margem e 6 de retaguarda. Deixe livres as áreas de seleção de raio 40 px e verifique também o espaço acima para os nomes das unidades. Não altere o alcance, as regras, a velocidade ou o spawn para resolver problemas visuais.

A progressão planejada traz grupos pequenos, enxames, tanques, corredores que só param ao serem bloqueados por Defender e chefes maiores. A dificuldade se estabiliza na onda 30 e continua em modo infinito. Preveja espaço visual para dois chefes e grupos densos. O PTD controla combate, XP, classes, ondas e sorteios. Simule apenas com peças geométricas de teste removíveis.

## Etapa 1 — prévia para aprovação

Produza uma prévia executável em Three.js r170 ou uma cena criada por script reproduzível. Mostre a câmera final limpa e a mesma vista com uma camada tática que possa ser desligada. Na camada técnica desenhe as curvas SVG, entradas, saídas e vagas do JSON. Permita mostrar os alcances de uma formação de até seis peças. Faça peças de teste percorrerem as duas rotas. Mostre como fica o momento mais cheio. Confira a leitura também a 836 × 470.

Explique brevemente duas decisões táticas reais usando coordenadas da planta. Compare uma defesa dividida com uma defesa de cobertura central. Meça a cobertura pela distância das vagas às curvas, sem prometer vitória. Se identificar problema de balanceamento, proponha separadamente uma revisão. Não modifique o piloto sem autorização.

Apresente a prévia e aguarde meu “APROVADO”. Preserve o código, a semente de geração e a cena para exportar exatamente a versão aprovada. Se só puder produzir texto, entregue o código completo da prévia executável desde esta etapa. Uma imagem conceitual sozinha não permite integrar a fase.

## Contrato de coordenadas para a integração

A batalha atual usa Phaser 3.90 em 1672 × 940. O novo cenário deve poder ser renderizado pelo Three.js 0.170 atrás da camada de combate. Use uma câmera ortográfica sem rotação lateral. Não aplique perspectiva, enquadramento automático ou zoom ao exportar.

- No JSON todos os valores estão em pixels nativos, origem no canto superior esquerdo, x para a direita e y para baixo. paths contém strings SVG absolutas com comandos M, L, H, V e Q. lane, front e rear contêm pares [x,y]. Não divida estes números por dois. A adaptação para o formato interno de vagas do PTD ficará com o Codex.
- Em Three.js use Y para cima, chão em Y=0, centro em (0,0,0). Câmera em (0,80,60), olhando para (0,0,0), up=(0,1,0). Frustum left=-50, right=50, top=50*940/1672, bottom=-top, near=0.1, far=260. Preserve a proporção com margens quando necessário.
- Para um ponto do JSON (x,y), use X=(x-836)*100/1672 e Z=(y-470)*100/(1672*0.8). O fator 0.8 compensa a inclinação. Confira que o centro vira (0,0,0). Amostre as curvas no espaço de pixels antes da conversão. Preserve a velocidade em pixels da simulação.
- A camada tática deve ser desenhada diretamente com o JSON também em 2D sobre a renderização. Projete os pontos 3D de volta à tela e confira erro máximo de 1 px no piso. Confira o alinhamento visual da estrada com as linhas centrais. Nenhuma árvore, pedra ou decoração pode ocultar as vagas ou as entradas na câmera final.

## Etapa 2 — após aprovação

Exporte um ZIP com a pasta bosque-dos-insetos contendo os seguintes arquivos.

1. scene.glb — cenário 3D real em glTF 2.0 binário, texturas embutidas, materiais padrão, sem dependências externas, Draco ou KTX2. Use escala e eixos já definidos. Separe os grupos Ground, Roads, Vegetation, Props e Animated. Preserve nomes dos elementos animáveis. Reutilize geometrias de árvores, pedras e arbustos. Não inclua peças de teste, interface ou luzes que dupliquem a iluminação do visualizador.
2. hunt.json — o mesmo JSON aprovado, com version, id, width, height, paths, lane, front e rear.
3. preview.html e arquivos locais necessários — visualizador que carrega o próprio GLB exportado e o JSON, com opção de ligar e desligar a camada tática. Inclua a configuração exata de luzes, sombras, cores, câmera e movimento da vegetação. Use caminhos relativos e indique como abrir em servidor HTTP local.
4. clean.png e tactical.png — duas capturas 1672 × 940 do GLB reaberto, uma limpa e outra com a planta sobreposta.
5. source/ — script gerador ou fonte editável, semente e instruções de reprodução. README.md com versões, origem dos materiais, triângulos, chamadas de desenho, tamanho do arquivo, medições realizadas e limitações. Não invente resultados.

Se o ambiente não conseguir anexar ZIP ou GLB, forneça os arquivos de texto completos, separados por nome, incluindo um gerador Three.js com GLTFExporter em modo binary:true, um botão “Exportar GLB” e outro “Salvar JSON”. O gerador deve produzir a mesma cena aprovada sem serviços externos, sem chaves e sem etapas manuais de modelagem. Inclua instruções para reproduzir as capturas. Nunca entregue um PNG plano como se fosse um modelo tridimensional.

Para hunts futuras, mantenha o contrato de câmera e exportação. Antes de criar uma geometria nova, pergunte pelo bioma, dificuldade e quantidade de rotas. Proponha primeiro a planta tática e aguarde aprovação antes da arte. As quantidades de vagas e o desenho das trilhas deste piloto são específicos do Bosque.
