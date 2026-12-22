import { vi } from "vitest";
import type { Platforms } from "@/entrypoints/enums/platforms.ts";
import { fakeBrowser } from "wxt/testing";
import englishMessages from "@/public/_locales/en/messages.json";
import { Catalog, fakeGetMessage } from "@/entrypoints/tests/fakeI18n.ts";

// Plain assignments rather than spies: vi.restoreAllMocks() must not undo them,
// and fakeBrowser.reset() leaves i18n alone.
fakeBrowser.i18n.getMessage = fakeGetMessage(englishMessages as Catalog) as typeof fakeBrowser.i18n.getMessage;
fakeBrowser.i18n.getUILanguage = () => "en-US";

// The original project's suites expect every store to claim unless told otherwise, so an unset mode
// claims there. storeModes.test.ts unmocks this and covers the real, cautious defaults.
vi.mock("@/entrypoints/utils/storeModes.ts", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/entrypoints/utils/storeModes.ts")>();
    return {
        ...actual,
        isNotifyOnly: (stored: unknown, platform: Platforms) => stored != null && actual.isNotifyOnly(stored, platform),
    };
});
