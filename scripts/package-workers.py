"""Create a source-only deployment ZIP without credentials or local state."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent.parent
out = root.parent / 'chimeg-fashion-workers.zip'
files = ['package.json', 'package-lock.json', 'wrangler.jsonc', 'worker-entry.js', 'worker.js', 'connection-check.js', 'page-access-check.js', 'page-posts.js', 'image-assistance.js', 'product-catalog.js', 'messenger-product.js', 'product-page.js', 'website.js', 'shopping.js', 'service-flow.js', 'service-questions.js', 'unanswered.js', 'orders.js', 'shopping-advice.js', 'conversation.js', 'bot.js', 'faq-index.js', 'language.js', 'text-format.js', 'dialogue.js', 'server.js', '.gitignore', '.env.example', '.dev.vars.example', 'README.md']
for directory in ['data', 'migrations', 'public', 'docs', 'test', 'scripts']:
    files.extend(str(p.relative_to(root)) for p in (root / directory).rglob('*') if p.is_file() and '__pycache__' not in p.parts)
files += ['comments.js', 'shop-knowledge.js', 'understand.js', 'catalogue-overview.js']
with ZipFile(out, 'w', ZIP_DEFLATED) as archive:
    for name in sorted(set(files)):
        archive.write(root / name, 'chimeg-fashion-chatbot/' + name)
with ZipFile(out) as archive:
    names = archive.namelist()
    assert not any(Path(name).name in {'.env', '.dev.vars'} or 'node_modules/' in name or '.wrangler/' in name or '.cloudflare-config/' in name for name in names)
print(f'Packaged {len(names)} public source files: {out}')
