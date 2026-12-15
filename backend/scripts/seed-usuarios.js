// Asigna contraseñas reales (hasheadas) a los usuarios del seed (admin, Carlos y Diego).
// Uso:  SEED_PASSWORD='UnaClaveSegura123' npm run seed:usuarios
// La contraseña nunca se guarda en archivos: se lee de la variable de entorno.
import bcrypt from 'bcrypt';
import pool from '../src/config/db.js';
import { passwordSchema } from '../src/validators/schemas.js';

const EMAILS = ['admin@barberia.com', 'carlos@barberia.com', 'diego@barberia.com'];

const resultado = passwordSchema.safeParse(process.env.SEED_PASSWORD ?? '');
if (!resultado.success) {
  console.error(
    `SEED_PASSWORD inválida: ${resultado.error.issues[0].message}\n` +
      "Ejemplo: SEED_PASSWORD='UnaClaveSegura123' npm run seed:usuarios"
  );
  process.exit(1);
}

try {
  const hash = await bcrypt.hash(resultado.data, 12);
  const [r] = await pool.query(
    'UPDATE usuarios SET password_hash = ?, email_verificado = 1 WHERE email IN (?)',
    [hash, EMAILS]
  );

  if (r.affectedRows === 0) {
    console.error('No se encontraron los usuarios del seed. ¿Ya ejecutaste database/seed.sql?');
    process.exitCode = 1;
  } else {
    console.log(`Contraseña actualizada para ${r.affectedRows} usuario(s) del seed.`);
    console.log('Cambia estas contraseñas antes de usar el sistema fuera de tu equipo.');
  }
} finally {
  await pool.end();
}
