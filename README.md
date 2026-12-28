# Site Qualidados

Site institucional estático (HTML, CSS e JavaScript), sem etapa de build.

## Rodar localmente

```bash
node server.js
```

Abra http://localhost:4173. Use sempre um servidor: abrindo os arquivos direto (`file://`), os módulos 3D não carregam.

## Estrutura

| Arquivo | O que faz |
| --- | --- |
| `index.html` | Home: hero 3D, Sobre nós, tour 3D, Grupo GPS, especialidades, soluções, QHead, história, cultura, presença, conteúdo, pessoas e contato |
| `institucional.html`, `servicos.html`, `esg.html`, `conteudo.html`, `pessoas.html`, `contato.html` | Páginas internas |
| `assets/css/style.css` | Todo o visual (tokens do design system QualiDados: vinho, dourado e neutros quentes; fontes Poppins e IBM Plex Mono) |
| `assets/js/layout.js` | Header, mega menu, menu mobile, rodapé, cortina de transição e ícones (compartilhados por todas as páginas) |
| `assets/js/main.js` | Interações e animações (GSAP + ScrollTrigger, Lenis) |
| `assets/js/maquete.js` | Motor das maquetes 3D (WebGL 2 direto, sem biblioteca): lê os arquivos de `assets/3d/`, monta a maquete, continua o terreno e o mar até a borda da tela, dia e noite, foco nas áreas, drone que segue o ponteiro e peças móveis |
| `assets/js/hero3d.js` | Topo da home: nuvem de partículas que vira engrenagem, mapa do Brasil, hélice e gêmeo digital (WebGL direto, sem biblioteca) |
| `assets/js/p6demo.js` | Demonstração do QHead com a tela do Primavera P6 (reprodução ilustrativa, dados fictícios): programar, nivelar, dissolver e devolver datas ao SAP |
| `assets/js/drone.js` | Tour "Onde atuamos": liga as cinco maquetes aos botões, pontos de interesse e controles da seção |
| `assets/3d/` | Maquetes prontas: geometria (`.maq`) e luz calculada de dia e de noite (`.webp`) |
| `tools/maquetes/` | Scripts em Python que modelam e iluminam as maquetes no Blender; ficam fora da publicação |
| `assets/js/dashboards.js` | Telas ilustrativas das soluções digitais |
| `assets/img/` | Logos oficiais, imagem de compartilhamento (`og.jpg`) e telas do QHead (`qhead/`) |
| `assets/img/cenas/` | Imagens das cenas 3D: capas do tour (`tour-1..5`, usadas enquanto o 3D carrega ou quando o computador não tem aceleração gráfica), topos das páginas e fotos das especialidades (`esp-*`) |
| `assets/video/` | Vídeo do QHead 2.2 (versão curta, sem telas do P6 real nem dados de acesso) e legenda |
| `assets/vendor/` | Bibliotecas hospedadas no próprio site |
| `404.html`, `robots.txt`, `vercel.json`, `.vercelignore` | Publicação |
| `comparativo-sede-3d.html` | Página interna de comparação; fica fora da publicação |

## Bibliotecas (em `assets/vendor/`)

- GSAP 3.12.5 + ScrollTrigger: animações ligadas ao scroll
- Lenis 1.1.13: rolagem suave

O 3D não usa biblioteca.

As fontes (Poppins, IBM Plex Mono e Sora, esta só no nome QHead) ficam em `assets/fonts/` (licença SIL OFL), sem chamada externa.

## Fotos das especialidades

Fotos do banco Pexels, sob a [licença Pexels](https://www.pexels.com/license/) (uso comercial e edição liberados, crédito opcional). Foram recortadas e passadas para o tom vinho; marcas de terceiros ficaram de fora.

| Arquivo | Foto original |
|---|---|
| `esp-paradas.webp` | https://www.pexels.com/photo/construction-workers-at-industrial-site-in-action-30223853/ |
| `esp-projetos.webp` | https://www.pexels.com/photo/man-and-woman-working-in-a-construction-site-8961026/ |
| `esp-ativos.webp` | https://www.pexels.com/photo/a-person-working-with-industrial-machinery-4440143/ |
| `esp-consultoria.webp` | https://www.pexels.com/photo/industrial-engineers-collaborating-in-factory-32845690/ |
| `esp-tecnologia.webp` | https://www.pexels.com/photo/advanced-control-room-in-el-agustino-lima-32529341/ |

## Maquetes 3D

A luz é calculada uma vez, no Blender, e o navegador só desenha o resultado. Por isso cada maquete pesa poucas centenas de KB e roda em computador simples e celular. Para mudar algo:

```bash
pip install bpy numpy pillow          # Blender como módulo do Python
cd tools/maquetes && mkdir -p out
python build.py p mat previa.png      # prévia rápida (acrescente "n" para ver à noite)
python build.py b mat out/mat.pkl     # calcula a luz (3 a 5 min em 4 núcleos)
python build.py m out/movers.pkl      # peças móveis: carros, navio, guindaste, drone
python pack.py ../../assets/3d mat pecas
```

Maquetes: `ssa`, `cam`, `mat`, `p58`, `arx`, todas em `scenes.py`; as peças básicas (tanque, coluna, forno, casa, palmeira) ficam em `kit.py`. O letreiro usa a Poppins Bold (`p700.ttf`, licença SIL OFL).

## Publicar na Vercel

O site fica na raiz do repositório, sem build: Framework Preset "Other", Build Command e Output Directory vazios. Cada push na `main` publica em produção; outras branches geram um preview.

Ao trocar de domínio, atualize a URL de `og:image` em `index.html`.

## Pontos de atenção

- **Formulário de contato**: sem backend, abre o e-mail do visitante já preenchido. Para envio direto, adicione `data-endpoint="URL"` ao `<form data-form>`; o site envia um POST em JSON para essa URL.
- **Animações reduzidas**: o site respeita a preferência do sistema (`prefers-reduced-motion`). O visitante pode trocar pelo botão no rodapé (a escolha fica salva no navegador).

## Conteúdo

Os textos vêm do site oficial, do portfólio, das apresentações do QHead e dos comunicados do Grupo GPS (aquisição anunciada em 22/09/2026 e concluída em 18/11/2026). As cenas 3D e os dashboards são ilustrativos. O ganho de tempo do QHead (≈ 180 para ≈ 30 min) é estimativa da equipe em cenário ideal: mantenha a ressalva.
