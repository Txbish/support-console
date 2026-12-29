import { rebuildDatabase } from "../helpers/rebuild-database";
import { E2E_DATABASE_URL } from "./env";

export default function setup() {
  return rebuildDatabase(new URL(E2E_DATABASE_URL));
}
