import { DatabaseSync } from 'node:sqlite';

console.log("TypeScript execution test!");
const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE test (id INTEGER PRIMARY KEY, name TEXT)");
db.exec("INSERT INTO test (name) VALUES ('Antigravity')");
const stmt = db.prepare("SELECT * FROM test");
console.log("Database result:", stmt.all());
