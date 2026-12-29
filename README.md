# Toby Porter-Smith: maps

My portfolio website. Interactive maps of energy, resources and political risk.

![Solar Panda’s reach in four African countries](assets/images/solar-panda-reach.jpg)

## Maps

| Map | Tools |
|---|---|
| [Solar Panda’s reach in four African countries](maps/interactive/solar-panda-reach/index.html) | R, JavaScript, MapLibre |
| [Arctic ice and shipping](maps/interactive/arctic-shipping/index.html) | Python, JavaScript, WebGL |

## How the site is organised

```
index.html            Maps (home page)
about.html            About me
cv.pdf                My CV
maps/interactive/     The maps themselves, one folder each:
  index.html            the page
  style.css             how it looks
  map.js                how it works
  data/                 the data it draws
  images/               terrain and other layers
assets/               Styles, fonts and images
```

It is plain HTML, CSS and JavaScript, with no build step. The interactive maps load their data from separate files, so view the site through a local server, such as the Live Server extension in VS Code.

## Data and credits

Each map lists its data sources. The data belongs to its original publishers, under their own licences.

Fonts: Archivo and Inter, SIL Open Font License.

Text, design and maps © 2026 Toby Porter-Smith.
