// JX Desk's globe (its NetworkGlobe widget), drawn from the same numbers. Decoration for the wide window only.
const COUNT = 70;
const RADIUS = 96;
const NODES = Array.from({length: COUNT}, (_, i) => {
    const radius = RADIUS * Math.sqrt((i + 0.5) / COUNT) * (1 - 0.05 * Math.sin(i * 7));
    const angle = i * Math.PI * (3 - Math.sqrt(5)) + 0.08 * Math.sin(i * 3);
    return {x: Math.cos(angle) * radius, y: Math.sin(angle) * radius};
});
const LINKS = NODES.flatMap((a, i) => NODES.slice(i + 1)
    .filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < 0.27 * RADIUS)
    .map((b) => ({a, b})));
const SPOKES = [COUNT - 1, COUNT - 4, COUNT - 6, COUNT - 9].map((i) => ({a: {x: 0, y: 0}, b: NODES[i]}));

function NetworkGlobe() {
    return (
        <svg className="network-globe" viewBox="-100 -100 200 200" aria-hidden="true" fill="currentColor">
            <path stroke="currentColor" strokeOpacity={0.28} strokeWidth={0.7}
                  d={[...LINKS, ...SPOKES].map(({a, b}) => `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}`).join("")}/>
            {NODES.map(({x, y}, i) => <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1.8 : 1.1}/>)}
            <circle r={15} fillOpacity={0.14}/>
            <circle r={6}/>
        </svg>
    );
}

export default NetworkGlobe;
