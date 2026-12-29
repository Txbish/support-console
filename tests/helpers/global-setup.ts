import { rebuildDatabase } from "./rebuild-database";
import { testDatabaseUrl } from "./test-db";

export default function setup() {
  return rebuildDatabase(testDatabaseUrl());
}
