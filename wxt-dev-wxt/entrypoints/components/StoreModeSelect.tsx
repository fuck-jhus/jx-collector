import {useStorage} from "@/entrypoints/hooks/useStorage.ts";
import {Platforms} from "@/entrypoints/enums/platforms.ts";
import {STORE_MODES_KEY, StoreMode, storeMode, StoreModes} from "@/entrypoints/utils/storeModes.ts";

const STORE_RISK: Partial<Record<Platforms, string>> = {
    [Platforms.Steam]: "Steam prohíbe scripts y bots: el modo automático puede costarte la cuenta.",
};

function StoreModeSelect({platform}: {platform: Platforms}) {
    const [modes, setModes] = useStorage<StoreModes>(STORE_MODES_KEY, {});
    const mode = storeMode(modes, platform);
    const risk = STORE_RISK[platform];

    return (
        <div className="store-mode">
            <select aria-label={`Modo de ${platform}`} value={mode}
                    onChange={(e) => setModes((current) => ({...current, [platform]: e.target.value as StoreMode}))}>
                <option value="notify">Solo avisar</option>
                <option value="auto">Canjear automáticamente</option>
            </select>
            {mode === "auto" && risk && <p className="setting-note">{risk}</p>}
        </div>
    );
}

export default StoreModeSelect;
