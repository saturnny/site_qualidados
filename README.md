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
| `index.html` | Home: hero 3D, Sobre nós, missão drone, Grupo GPS, especialidades, soluções, QHead, história, cultura, presença, conteúdo, pessoas e contato |
| `institucional.html`, `servicos.html`, `esg.html`, `conteudo.html`, `pessoas.html`, `contato.html` | Páginas internas |
| `assets/css/style.css` | Todo o visual (tokens do design system QualiDados: vinho, dourado e neutros quentes; fontes Poppins e IBM Plex Mono) |
| `assets/js/layout.js` | Header, mega menu, menu mobile, rodapé, cortina de transição e ícones (compartilhados por todas as páginas) |
| `assets/js/main.js` | Interações e animações (GSAP + ScrollTrigger, Lenis) |
| `assets/js/hero3d.js` | Partículas 3D do hero (Three.js): engrenagem, mapa do Brasil, hélice e gêmeo digital |
| `assets/js/p6demo.js` | Demonstração do QHead com a tela do Primavera P6 (reprodução ilustrativa, dados fictícios): programar, nivelar, dissolver e devolver datas ao SAP |
| `assets/js/drone.js` | Missão drone: sede e locais de contratos em 3D (Three.js), com três pontos de interesse por destino (`POIS`, na mesma ordem dos botões `data-poi` do `index.html`), resolução adaptativa e sombras calculadas só ao trocar de destino |
| `assets/js/dashboards.js` | Telas ilustrativas das soluções digitais |
| `assets/img/` | Logos oficiais, imagem de compartilhamento (`og.jpg`) e telas do QHead (`qhead/`) |
| `assets/img/cenas/` | Imagens das cenas 3D: capas do tour (`tour-1..5`, usadas enquanto o 3D carrega ou quando o computador não tem aceleração gráfica), topos das páginas e especialidades |
| `assets/video/` | Vídeo do QHead 2.2 (versão curta, sem telas do P6 real nem dados de acesso) e legenda |
| `assets/vendor/` | Bibliotecas hospedadas no próprio site |
| `404.html`, `robots.txt`, `vercel.json`, `.vercelignore` | Publicação |
| `comparativo-sede-3d.html` | Página interna de comparação; fica fora da publicação |

## Bibliotecas (em `assets/vendor/`)

- GSAP 3.12.5 + ScrollTrigger: animações ligadas ao scroll
- Lenis 1.1.13: rolagem suave
- Three.js 0.160, via import map em `index.html`
- `three-post.min.js`: oclusão ambiente ([N8AO](https://github.com/N8python/n8ao) 2.1.2, CC0) e bloom/passes do Three.js 0.160 (MIT), carregado só no computador; sem ele o tour segue funcionando

As fontes (Poppins, IBM Plex Mono e Sora, esta só no nome QHead) ficam em `assets/fonts/` (licença SIL OFL), sem chamada externa.

## Publicar na Vercel

O site fica na raiz do repositório, sem build: Framework Preset "Other", Build Command e Output Directory vazios. Cada push na `main` publica em produção; outras branches geram um preview.

Ao trocar de domínio, atualize a URL de `og:image` em `index.html`.

## Pontos de atenção

- **Formulário de contato**: sem backend, abre o e-mail do visitante já preenchido. Para envio direto, adicione `data-endpoint="URL"` ao `<form data-form>`; o site envia um POST em JSON para essa URL.
- **Animações reduzidas**: o site respeita a preferência do sistema (`prefers-reduced-motion`). O visitante pode trocar pelo botão no rodapé (a escolha fica salva no navegador).

## Conteúdo

Os textos vêm do site oficial, do portfólio, das apresentações do QHead e dos comunicados do Grupo GPS (aquisição anunciada em 22/09/2026 e concluída em 18/11/2026). As cenas 3D e os dashboards são ilustrativos. O ganho de tempo do QHead (≈ 180 para ≈ 30 min) é estimativa da equipe em cenário ideal: mantenha a ressalva.
