import { isNotifyOnly, STORE_MODES_KEY } from "@/entrypoints/utils/storeModes.ts";
import {useStorageValue} from "@/entrypoints/hooks/useStorage.ts";
import {useOptionalAccess} from "@/entrypoints/hooks/useOptionalAccess.ts";
import {FreeGame} from "@/entrypoints/types/freeGame.ts";
import {canClaimFromCard, pickablePlatforms} from "@/entrypoints/utils/listOnly.ts";

// Live: the switches and site access can change while the popup is open.
export function useCardClaims(): (game: FreeGame) => boolean {
    const steamCheck = useStorageValue<boolean>("steamCheck");
    const epicCheck = useStorageValue<boolean>("epicCheck");
    const gogCheck = useStorageValue<boolean>("gogCheck");
    const indieGalaCheck = useStorageValue<boolean>("indieGalaCheck");
    const storeModes = useStorageValue<unknown>(STORE_MODES_KEY);
    const {granted} = useOptionalAccess();
    const platforms = pickablePlatforms({steamCheck, epicCheck, gogCheck, indieGalaCheck}, granted);
    return (game) => !isNotifyOnly(storeModes, game.platform) && canClaimFromCard(game, platforms);
}
