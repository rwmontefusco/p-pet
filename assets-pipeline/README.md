# Pipeline de assets (web)

Mesmo princípio do documento técnico: nenhum asset entra feito à mão. Cada um sai de um prompt versionado
e de um script, e dá para regerar tudo depois de mudar o estilo.

1. **Prompt:** `prompts/<asset>.yaml` (tipo, prompt, imagem de referência, estilo, seed). Os YAML do pacote
   de teste do Meshy continuam valendo.
2. **Geração:** script que chama a API do Meshy e salva o original em `out/` (fora do jogo, no .gitignore).
   A chave fica em `.env`, nunca no repositório, e o CI nunca gera assets.
3. **Otimização 3D:** o Blender sai do caminho. O glTF-Transform faz o mesmo por linha de comando, em Node:
   ```
   npx @gltf-transform/cli optimize out/coelho.glb ../public/models/coelho.glb --simplify-ratio 0.5 --texture-compress webp --texture-size 1024
   ```
   Confira o resultado com `npx @gltf-transform/cli inspect ../public/models/coelho.glb` (meta: até 5 mil triângulos por bicho, 1,5 mil por prop).
4. **Import:** preencha `model: "models/coelho.glb"` em `src/content/characters.ts`. O carregador
   (`src/board/assets.ts`) usa o modelo e cai no placeholder se o arquivo falhar.
5. **Pivô e escala:** pé em y=0, olhando para +z, altura ~1,1. É o mesmo combinado dos placeholders.
6. **Registro:** `manifest.json` liga cada asset ao prompt, à ferramenta, à seed e à data (rastreio de licença).

2D dos mini-games: sprites PNG/WebP em `public/sprites/<minigame>/`, desenhados no canvas com `drawImage`.
