# Протеин — карусели для карточки товара (WB)

Тестовое задание: 5 каруселей × 4–6 слайдов к одному товару (протеин).
Формат: 4:5, 1080×1350 px, PNG. Язык: русский + английские акценты.

## Структура

```
carousels/carousel-01..05/   — готовые PNG слайды (1-cover … N-final)
design/carousel-01..05/      — HTML-исходники слайдов (редактируемые)
design/index.html            — галерея превью всех слайдов
assets/                      — изображения товара (AI-рендеры)
scripts/render.mjs             — рендер HTML → PNG (headless Chromium)
scripts/check.mjs              — автопроверки: покрытие глифов шрифтами, размер, пустота
scripts/base.css               — дизайн-токены и локальные шрифты (латиница + кириллица)
```

## Сборка

```bash
node scripts/render.mjs design/carousel-XX/slide-YY.html   # один слайд
node scripts/check.mjs  design/carousel-XX/slide-YY.html   # проверка
node scripts/make-gallery.mjs && node scripts/serve.mjs      # галерея на :3000
```

Слайды свёрстаны кодом (не нейросетью): текст всегда чёткий, без «иероглифов».
