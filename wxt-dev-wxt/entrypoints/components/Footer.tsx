import {t} from "@/entrypoints/utils/i18n.ts";
import {openProblemReport} from "@/entrypoints/utils/problemReport.ts";

// The original project keeps its credit; everything else points to this repository.
function Footer() {
    return (
        <footer className="app-footer">
            <a href="https://github.com/fuck-jhus/jx-collector" target="_blank" rel="noopener noreferrer">GitHub</a>
            <button type="button" className="link-button" onClick={() => void openProblemReport()}>
                {t("reportProblemFooter")}
            </button>
            <a href="https://github.com/spin311/epic-free-games-claim" target="_blank" rel="noopener noreferrer">Basado en Free Game Claimer</a>
        </footer>
    );
}

export default Footer;
