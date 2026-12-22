import {FormEvent, useState} from "react";
import {useStorage, useStorageValue} from "@/entrypoints/hooks/useStorage.ts";
import {DealsError, DealsProblem, GameMatch, MAX_WATCHED, searchGames} from "@/entrypoints/utils/dealsApi.ts";
import {
    Deal, dealLine, DEALS_KEY_KEY, DEALS_RULES_KEY, DEALS_SNAPSHOT_KEY, DEALS_WATCH_KEY, DealsRules, DealsSnapshot,
    DEFAULT_RULES, WatchedGame,
} from "@/entrypoints/utils/deals.ts";

const PROBLEMS: Record<DealsProblem, string> = {
    key: "IsThereAnyDeal no aceptó la clave. Cámbiala al final de esta página.",
    limit: "Se alcanzó el límite de consultas. Se reintentará más tarde.",
    network: "No se pudo conectar con IsThereAnyDeal. Se reintentará más tarde.",
    answer: "IsThereAnyDeal respondió algo inesperado. Puede que haya cambiado su API.",
};

function DealsPanel() {
    const [apiKey, setApiKey] = useStorage<string>(DEALS_KEY_KEY, "");
    const [stored, setRules] = useStorage<Partial<DealsRules>>(DEALS_RULES_KEY, DEFAULT_RULES);
    const rules: DealsRules = {...DEFAULT_RULES, ...stored};
    const [watch, setWatch] = useStorage<WatchedGame[]>(DEALS_WATCH_KEY, []);
    const snapshot = useStorageValue<DealsSnapshot>(DEALS_SNAPSHOT_KEY);
    const [isChecking, setIsChecking] = useState(false);

    async function check() {
        setIsChecking(true);
        try {
            await browser.runtime.sendMessage({target: "deals"});
        } catch (e) {
            console.error("Asking for a deals check failed:", e);
        } finally {
            setIsChecking(false);
        }
    }

    const updateRules = (change: Partial<DealsRules>) => setRules((now) => ({...now, ...change}));
    const add = (game: GameMatch) => setWatch((now) =>
        now.some((entry) => entry.id === game.id) || now.length >= MAX_WATCHED ? now : [...now, {...game, maxPrice: null}]);

    if (!apiKey) return <div className="tab-content"><KeyForm onSave={setApiKey}/></div>;

    return (
        <div className="tab-content">
            {snapshot?.problem && <p className="setting-note" role="alert">{PROBLEMS[snapshot.problem]}</p>}
            <section className="group">
                <h2 className="section-heading">Mi lista</h2>
                <GameSearch apiKey={apiKey} onAdd={add}/>
                {watch.length === 0 && <p className="deal-meta">Busca un juego para que te avise cuando baje.</p>}
                {watch.map((game) => (
                    <WatchedRow key={game.id} game={game} deal={snapshot?.watched.find((deal) => deal.id === game.id)}
                                onMaxPrice={(maxPrice) => setWatch((now) => now.map((entry) => entry.id === game.id ? {...entry, maxPrice} : entry))}
                                onRemove={() => setWatch((now) => now.filter((entry) => entry.id !== game.id))}/>
                ))}
            </section>

            <section className="group">
                <h2 className="section-heading">Avisarme cuando</h2>
                <label className="deal-field">Descuento mínimo (%)
                    <input type="number" min={1} max={100} value={rules.minCut}
                           onChange={(e) => updateRules({minCut: Math.min(100, Math.max(1, Math.round(Number(e.target.value)) || 1))})}/>
                </label>
                <label className="deal-field">También en su mínimo histórico
                    <input type="checkbox" checked={rules.atLow} onChange={(e) => updateRules({atLow: e.target.checked})}/>
                </label>
                <label className="deal-field">Solo Steam, Epic y GOG
                    <input type="checkbox" checked={rules.ownStoresOnly} onChange={(e) => updateRules({ownStoresOnly: e.target.checked})}/>
                </label>
                <button type="button" className="btn btn-secondary" onClick={check} disabled={isChecking}>
                    {isChecking ? "Buscando…" : "Buscar ofertas ahora"}
                </button>
                {snapshot?.checkedAt && (
                    <p className="deal-meta">Precios de {rules.country}, revisados el {new Date(snapshot.checkedAt).toLocaleString("es-GT")}</p>
                )}
            </section>

            <section className="group">
                <h2 className="section-heading">Ofertas destacadas</h2>
                {!snapshot?.top.length && <p className="deal-meta">Todavía no hay ofertas que cumplan tus reglas.</p>}
                {snapshot?.top.map((deal) => <DealRow key={`${deal.id}|${deal.offer.shop}`} deal={deal}/>)}
            </section>
            <button type="button" className="link-button" onClick={() => setApiKey("")}>Cambiar la clave de IsThereAnyDeal</button>
        </div>
    );
}

function KeyForm({onSave}: {onSave: (key: string) => void}) {
    const [draft, setDraft] = useState("");
    function save(e: FormEvent) {
        e.preventDefault();
        if (draft.trim()) onSave(draft.trim());
    }
    return (
        <form className="group" onSubmit={save}>
            <h2 className="section-heading">Conecta las ofertas</h2>
            <p>Los precios vienen de IsThereAnyDeal, que pide una clave gratuita.</p>
            <ol className="deal-steps">
                <li>Crea una cuenta y registra una aplicación en <a href="https://isthereanydeal.com/apps/" target="_blank" rel="noopener noreferrer">isthereanydeal.com/apps</a>.</li>
                <li>Copia su «API key» y pégala aquí.</li>
            </ol>
            <input type="password" autoComplete="off" aria-label="Clave de IsThereAnyDeal" value={draft} onChange={(e) => setDraft(e.target.value)}/>
            <button type="submit" className="btn btn-primary" disabled={!draft.trim()}>Guardar</button>
            <p className="deal-meta">Se guarda solo en este navegador.</p>
        </form>
    );
}

function GameSearch({apiKey, onAdd}: {apiKey: string; onAdd: (game: GameMatch) => void}) {
    const [title, setTitle] = useState("");
    const [found, setFound] = useState<GameMatch[] | null>(null);
    const [problem, setProblem] = useState<DealsProblem | null>(null);

    async function search(e: FormEvent) {
        e.preventDefault();
        if (!title.trim()) return;
        setProblem(null);
        try {
            setFound(await searchGames(apiKey, title.trim()));
        } catch (error) {
            setFound(null);
            setProblem(error instanceof DealsError ? error.problem : "network");
        }
    }

    return (
        <>
            <form className="deal-search" onSubmit={search}>
                <input type="search" placeholder="Nombre del juego" aria-label="Nombre del juego" value={title}
                       onChange={(e) => setTitle(e.target.value)}/>
                <button type="submit" className="btn btn-secondary">Buscar</button>
            </form>
            {problem && <p className="setting-note" role="alert">{PROBLEMS[problem]}</p>}
            {found?.length === 0 && <p className="deal-meta">No se encontró ese juego.</p>}
            {found?.map((game) => (
                <div className="deal-row" key={game.id}>
                    <span className="deal-title" translate="no">{game.title}</span>
                    <button type="button" className="btn btn-secondary" aria-label={`Agregar ${game.title}`}
                            onClick={() => { onAdd(game); setFound(null); setTitle(""); }}>Agregar</button>
                </div>
            ))}
        </>
    );
}

interface WatchedRowProps {
    game: WatchedGame;
    deal?: Deal;
    onMaxPrice: (maxPrice: number | null) => void;
    onRemove: () => void;
}

function WatchedRow({game, deal, onMaxPrice, onRemove}: WatchedRowProps) {
    return (
        <div className="deal-row">
            <div className="deal-title">
                {deal ? <a href={deal.offer.url} target="_blank" rel="noopener noreferrer" translate="no">{game.title}</a>
                    : <span translate="no">{game.title}</span>}
                <p className={deal?.matches ? "deal-hit" : "deal-meta"}>{deal ? dealLine(deal) : "Sin precio todavía"}</p>
            </div>
            <input type="number" min={0} step="0.01" placeholder="Máx." aria-label={`Precio máximo de ${game.title}`} value={game.maxPrice ?? ""}
                   onChange={(e) => onMaxPrice(e.target.value === "" ? null : Math.max(0, Number(e.target.value)))}/>
            <button type="button" className="btn btn-quiet" aria-label={`Quitar ${game.title}`} onClick={onRemove}>✕</button>
        </div>
    );
}

function DealRow({deal}: {deal: Deal}) {
    return (
        <div className="deal-row">
            <div className="deal-title">
                <a href={deal.offer.url} target="_blank" rel="noopener noreferrer" translate="no">{deal.title}</a>
                <p className="deal-meta">{dealLine(deal)}</p>
            </div>
        </div>
    );
}

export default DealsPanel;
