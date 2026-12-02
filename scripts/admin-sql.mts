// Prints the SQL to create the first admin account (password = IC digits).
import { hashPassword } from "../lib/password";
const [code, name, ic] = process.argv.slice(2);
const h = await hashPassword(ic.replace(/\D/g, ""));
console.log(`insert into staff(code, name, unit, role, password_hash) values ('${code}', '${name}', 'MATEMATIK', 'admin', '${h}') on conflict (name) do update set role = 'admin', code = excluded.code;`);
