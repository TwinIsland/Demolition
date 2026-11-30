import { loadCatalog } from "./modules/catalog.browser";
import { mountDeviceNotice, mountInstallHint } from "./ui/device-notice";
import { loading } from "./ui/loading";
import { fitTouchViewport, holdFullscreen } from "./input/touch";

fitTouchViewport();
holdFullscreen();

mountDeviceNotice();
mountInstallHint();

void loadCatalog()
  .then(() => import("./main"))
  .catch(loading.fail);
