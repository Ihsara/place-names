// Draws the two lands and the real names from the baked file, and fills the numbers in the text from it.
(() => {
  const root = document.documentElement;
  const map = document.getElementById("map");
  const closer = document.getElementById("names");
  const percent = (share) => `${(share * 100).toFixed(1)}%`;
  const FORMAT = {
    south_maki_share: percent,
    north_vaara_share: percent,
    pair_share: (share) => `${Math.round(share * 10)} in 10`,
    total: (names) => names.toLocaleString("en-US"),
  };
  // As in hill.css. In em, so that a reader's larger text gets the phone's fewer, bigger names.
  const WIDE = matchMedia("(min-width: 37.5em)");
  // The only four words on the first map, in map units (kilometres from the top left corner).
  const WORDS = [
    { id: "w-maki", text: "mäki", kind: "giant", lang: "fi", x: 312, y: 918 },
    { id: "w-vaara", text: "vaara", kind: "giant", lang: "fi", x: 400, y: 302 },
    { id: "w-varri", text: "várri", kind: "local", lang: "se", x: 440, y: 76, anchor: "middle" },
    { id: "w-berg", text: "berg", kind: "local", lang: "sv", x: 98, y: 792, anchor: "end" },
  ];

  function el(name, attributes, text = "") {
    const node = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attributes)) {
      if (value != null) node.setAttribute(key, value);
    }
    node.textContent = text;
    return node;
  }

  function nameOnHill({ stem, ending, word, x, y }) {
    const name = el("text", { x, y, dy: ".33em", lang: "fi" }, stem);
    const end = el("tspan", { class: word === "mäki" ? "maki" : "vaara" }, ending);
    name.append(end);
    return name;
  }

  // Everything is built before anything is shown: a gap in the data throws here, and the page falls back.
  function draw({ size, land, pale, bands, counts, views, name_size, names }) {
    const total = counts.maki + counts.vaara;
    const numbers = [...document.querySelectorAll("[data-n]")].map((span) => {
      const value = { ...counts, total }[span.dataset.n];
      if (!Number.isFinite(value)) throw new Error(`hills.json: no ${span.dataset.n}`);
      return [span, FORMAT[span.dataset.n](value)];
    });
    const area = (d, attributes) => el("path", { d, "fill-rule": "evenodd", ...attributes });
    const areas = () => [
      area(land, { class: "land-shape" }),
      area(pale, { class: "pale" }),
      ...bands.map((b) => area(b.d, { "data-word": b.word, "data-level": b.level })),
    ];
    const sets = Object.fromEntries(["phone", "desktop"].map((key) => [key, {
      view: views[key].join(" "),
      ratio: views[key][2] / views[key][3],
      size: name_size[key],
      names: names[key].map(nameOnHill),
    }]));
    const shapes = [
      ...areas(),
      ...WORDS.map((w) => el("text",
        { id: w.id, class: w.kind, lang: w.lang, x: w.x, y: w.y, "text-anchor": w.anchor }, w.text)),
    ];
    map.setAttribute("viewBox", `0 0 ${size[0]} ${size[1]}`);
    map.replaceChildren(...shapes);
    for (const [span, text] of numbers) span.textContent = text;

    const labels = el("g", {});
    closer.replaceChildren(...areas(), labels);
    const choose = () => {
      const set = sets[WIDE.matches ? "desktop" : "phone"];
      closer.setAttribute("viewBox", set.view);
      closer.parentElement.style.setProperty("--ratio", set.ratio);
      labels.setAttribute("font-size", set.size);
      labels.replaceChildren(...set.names);
      document.getElementById("shown").textContent = set.names.length;
    };
    WIDE.addEventListener("change", choose);
    choose();

    // The small words keep their size on screen while the map changes size.
    const fit = () => map.style.setProperty("--u", size[0] / map.clientWidth);
    new ResizeObserver(fit).observe(map);
    fit();
  }

  fetch("data/hills.json?v=1.1.0")
    .then((answer) => {
      if (!answer.ok) throw new Error(`hills.json: ${answer.status}`);
      return answer.json();
    })
    .then(draw)
    .then(() => { root.dataset.ready = "1"; })
    .catch((error) => {
      console.warn("The map did not load.", error);
      document.getElementById("no-map").hidden = false;
      root.dataset.ready = "failed";
    });
})();
