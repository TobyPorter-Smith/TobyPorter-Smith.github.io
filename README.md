# Toby Porter-Smith: maps and research

My portfolio website. Interactive maps and research on energy, resources and political risk.

![Solar Panda’s reach in four African countries](assets/images/solar-panda-reach.jpg)

## Maps

| Map | Tools |
|---|---|
| [Solar Panda’s reach in four African countries](maps/interactive/solar-panda-reach/index.html) | R, MapLibre |
| [Arctic ice and shipping](maps/interactive/arctic-shipping/index.html) | Python |

## Research

| Paper | Method |
|---|---|
| [How certain is uranium demand?](research/uranium-demand.html) | Monte Carlo simulation |
| [Uranium supply outlook, 2025 to 2040](research/uranium-supply.html) | Monte Carlo simulation |
| [Measuring instability in 145 countries](research/measuring-instability.html) | Bayesian hidden Markov model |

## How the site is organised

```
index.html            Maps (home page)
research.html         Research
about.html            About me
cv.pdf                My CV
maps/interactive/     The maps themselves, one folder each:
  index.html            the page
  style.css             how it looks
  map.js                how it works
  data/                 the data it draws
  images/               terrain and other layers
research/             A page for each paper
assets/               Styles, fonts and images
```

It is plain HTML, CSS and JavaScript, with no build step. The interactive maps load their data from separate files, so view the site through a local server, such as the Live Server extension in VS Code.

## Data and credits

Each map and paper lists its data sources. The data belongs to its original publishers, under their own licences.

Fonts: Archivo and Inter, SIL Open Font License.

Text, design and maps © 2026 Toby Porter-Smith.
