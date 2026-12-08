from pathlib import Path
from PIL import Image

source = Path('/home/ubuntu/nexo-music/assets/images/nexo-icon-a.png')
outputs = [
    Path('/tmp/nexo-icon.png'),
    Path('/tmp/nexo-android-foreground.png'),
    Path('/tmp/nexo-android-monochrome.png'),
]

image = Image.open(source).convert('RGB').resize((1024, 1024), Image.Resampling.LANCZOS)
optimized = image.quantize(colors=256, method=Image.Quantize.MEDIANCUT)
for output in outputs:
    optimized.save(output, format='PNG', optimize=True)
    print(f'{output}: {output.stat().st_size} bytes')
