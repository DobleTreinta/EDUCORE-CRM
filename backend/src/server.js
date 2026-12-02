const express = require('express');
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const app = express();
// Permitir conexión entre EDUCORE Frontend y Backend
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', 'http://localhost:5173');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
        return res.sendStatus(204);
    }

    next();
});
const pool = require('./config/database');
const PORT = 3000;
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { execFile } = require('child_process');

const WHATSAPP_UPLOADS_DIR = path.join(
    __dirname,
    '..',
    'uploads',
    'whatsapp'
);

if (!fs.existsSync(WHATSAPP_UPLOADS_DIR)) {
    fs.mkdirSync(WHATSAPP_UPLOADS_DIR, {
        recursive: true
    });
}
// ==========================================
// MULTER - ARCHIVOS ENVIADOS DESDE EDUCORE
// ==========================================

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 20 * 1024 * 1024
    },

    fileFilter: (req, file, cb) => {

        const tiposPermitidos = [
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-powerpoint',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            'text/plain'
        ];

        if (
    file.mimetype.startsWith('image/') ||
    file.mimetype.startsWith('audio/') ||
    tiposPermitidos.includes(file.mimetype)
) {
    return cb(null, true);
}

        cb(
            new Error(
                'Tipo de archivo no permitido'
            )
        );
    }
    
});
// ==========================================
// CONVERTIR AUDIO WEBM A OGG / OPUS
// ==========================================

function convertirAudioAOgg(bufferEntrada) {

    return new Promise((resolve, reject) => {

        const nombreBase =
            `${Date.now()}_${Math.random()
                .toString(36)
                .slice(2, 10)}`;

        const rutaEntrada =
            path.join(
                WHATSAPP_UPLOADS_DIR,
                `${nombreBase}_entrada.webm`
            );

        const rutaSalida =
            path.join(
                WHATSAPP_UPLOADS_DIR,
                `${nombreBase}.ogg`
            );

        fs.writeFileSync(
            rutaEntrada,
            bufferEntrada
        );

        execFile(
            'ffmpeg',
            [
                '-y',
                '-i',
                rutaEntrada,
                '-vn',
                '-c:a',
                'libopus',
                '-b:a',
                '32k',
                '-ar',
                '48000',
                '-ac',
                '1',
                rutaSalida
            ],
            (error) => {

                try {
                    if (fs.existsSync(rutaEntrada)) {
                        fs.unlinkSync(rutaEntrada);
                    }
                } catch (errorEliminar) {
                    console.log(
                        '⚠️ No se pudo eliminar temporal:',
                        errorEliminar.message
                    );
                }

                if (error) {

                    console.error(
                        '❌ FFmpeg no pudo convertir el audio:',
                        error.message
                    );

                    return reject(error);
                }

                try {

                    const bufferOgg =
                        fs.readFileSync(rutaSalida);

                    resolve({
                        buffer: bufferOgg,
                        ruta: rutaSalida,
                        nombre: `${nombreBase}.ogg`
                    });

                } catch (errorLectura) {

                    reject(errorLectura);
                }
            }
        );
    });
}
// Permitir acceder a los archivos multimedia desde el frontend
app.use(
    '/uploads/whatsapp',
    express.static(WHATSAPP_UPLOADS_DIR)
);
app.use(express.json());
// ==========================================
// VERIFICAR TOKEN JWT
// ==========================================

const verificarToken = (req, res, next) => {

    const autorizacion = req.headers.authorization

    if (!autorizacion) {
        return res.status(401).json({
            error: 'Token no proporcionado'
        })
    }

    const partes = autorizacion.split(' ')

    if (
        partes.length !== 2 ||
        partes[0] !== 'Bearer' ||
        !partes[1]
    ) {
        return res.status(401).json({
            error: 'Formato de token inválido'
        })
    }

    const token = partes[1]

    try {

        const datosToken = jwt.verify(
            token,
            process.env.JWT_SECRET
        )

        req.usuario = datosToken

        next()

    } catch (error) {

        return res.status(401).json({
            error: 'Token inválido o expirado'
        })
    }
}
// ==========================================
// VERIFICAR ROL ADMINISTRADOR
// ==========================================

const verificarAdministrador = (req, res, next) => {

    if (!req.usuario) {
        return res.status(401).json({
            error: 'Usuario no autenticado'
        })
    }

    if (req.usuario.rol !== 'administrador') {
        return res.status(403).json({
            error: 'Acceso exclusivo para administradores'
        })
    }

    next()
}
// ==========================================
// VERIFICAR ACCESO A CONVERSACIÓN
// ==========================================


const verificarAccesoConversacion = async (req, res, next) => {
    try {
        const idConversacion = req.params.id;
        const idUsuario = req.usuario.id_usuario;
        const rol = req.usuario.rol;

        if (!idConversacion) {
            return res.status(400).json({
                error: 'Conversación no especificada'
            });
        }

        const resultado = await pool.query(`
            SELECT
                id_conversacion,
                id_usuario_asesora,
                id_numero
            FROM conversaciones
            WHERE id_conversacion = $1
            LIMIT 1;
        `, [idConversacion]);

        if (resultado.rows.length === 0) {
            return res.status(404).json({
                error: 'Conversación no encontrada'
            });
        }

        const conversacion = resultado.rows[0];

        // El administrador general puede acceder a todos los números.
        if (rol === 'administrador') {
            return next();
        }

        // Solo se permiten roles operativos conocidos.
        if (rol !== 'asesora' && rol !== 'administracion') {
            return res.status(403).json({
                error: 'Rol sin permisos para acceder a conversaciones'
            });
        }

        // Comprobar que el número pertenece al usuario.
        const permiso = await pool.query(`
            SELECT 1
            FROM asesoras_numeros
            WHERE id_usuario = $1
              AND id_numero = $2
            LIMIT 1;
        `, [idUsuario, conversacion.id_numero]);

        if (permiso.rows.length === 0) {
            return res.status(403).json({
                error: 'No tienes acceso a este número de WhatsApp'
            });
        }

        // Una conversación sin asignar debe tomarse primero.
        if (conversacion.id_usuario_asesora == null) {
            return res.status(403).json({
                error: 'Primero debes tomar la conversación'
            });
        }

        // Impedir acceso a conversaciones asignadas a otro usuario.
        if (
            String(conversacion.id_usuario_asesora) !==
            String(idUsuario)
        ) {
            return res.status(403).json({
                error: 'Esta conversación está asignada a otro usuario'
            });
        }

        return next();

    } catch (error) {
        console.error(
            '❌ Error verificando acceso a conversación:',
            error
        );

        return res.status(500).json({
            error: 'Error verificando acceso a la conversación'
        });
    }
};

// ==========================================
// VERIFICAR ACCESO A CONTACTO
// ==========================================


const verificarAccesoContacto = async (req, res, next) => {
    try {
        const idContacto = req.params.id;
        const idUsuario = req.usuario.id_usuario;
        const rol = req.usuario.rol;

        if (!/^[1-9]\d*$/.test(String(idContacto))) {
            return res.status(400).json({
                error: 'ID de contacto inválido'
            });
        }

        if (rol === 'administrador') {
            return next();
        }

        if (rol !== 'asesora' && rol !== 'administracion') {
            return res.status(403).json({
                error: 'No tienes permisos para modificar contactos'
            });
        }

        const resultado = await pool.query(`
            SELECT 1
            FROM conversaciones c
            INNER JOIN asesoras_numeros an
                ON an.id_numero = c.id_numero
            WHERE c.id_contacto = $1
              AND c.id_usuario_asesora = $2
              AND an.id_usuario = $2
            LIMIT 1;
        `, [idContacto, idUsuario]);

        if (resultado.rows.length === 0) {
            return res.status(403).json({
                error: 'No tienes permiso para modificar este contacto'
            });
        }

        return next();

    } catch (error) {
        console.error(
            '❌ Error verificando acceso al contacto:',
            error.message
        );

        return res.status(500).json({
            error: 'Error verificando acceso al contacto'
        });
    }
};

// ==========================================
// VERIFICAR ACCESO DE LECTURA
// ==========================================


const verificarLecturaConversacion = async (req, res, next) => {
    try {
        const { id } = req.params;
        const idUsuario = req.usuario.id_usuario;
        const rol = req.usuario.rol;

        if (!/^[1-9]\d*$/.test(String(id))) {
            return res.status(400).json({
                error: 'ID de conversación inválido'
            });
        }

        const resultado = await pool.query(`
            SELECT
                id_conversacion,
                id_usuario_asesora,
                id_numero
            FROM conversaciones
            WHERE id_conversacion = $1
            LIMIT 1;
        `, [id]);

        if (resultado.rows.length === 0) {
            return res.status(404).json({
                error: 'Conversación no encontrada'
            });
        }

        const conversacion = resultado.rows[0];

        // Administrador general: acceso a todos los números
        if (rol === 'administrador') {
            return next();
        }

        // Solo roles operativos autorizados
        if (rol !== 'asesora' && rol !== 'administracion') {
            return res.status(403).json({
                error: 'No tienes permisos para leer conversaciones'
            });
        }

        // Verificar que el usuario tenga asignado este número
        const permiso = await pool.query(`
            SELECT 1
            FROM asesoras_numeros
            WHERE id_usuario = $1
              AND id_numero = $2
            LIMIT 1;
        `, [idUsuario, conversacion.id_numero]);

        if (permiso.rows.length === 0) {
            return res.status(403).json({
                error: 'No tienes acceso a este número de WhatsApp'
            });
        }

        // Permitir leer conversaciones sin asignar
        // únicamente del número autorizado
        if (conversacion.id_usuario_asesora == null) {
            return next();
        }

        // Si está asignada, solamente su responsable puede leerla
        if (
            String(conversacion.id_usuario_asesora) !==
            String(idUsuario)
        ) {
            return res.status(403).json({
                error: 'Esta conversación está asignada a otro usuario'
            });
        }

        return next();

    } catch (error) {
        console.error(
            '❌ Error verificando lectura de conversación:',
            error.message
        );

        return res.status(500).json({
            error: 'Error verificando acceso a la conversación'
        });
    }
};

app.get('/api', (req, res) => {
    res.json({
        sistema: 'EDUCORE',
        estado: 'Backend funcionando'
    });
});
pool.query('SELECT NOW()')
    .then(result => {
        console.log('✅ PostgreSQL conectado correctamente');
        console.log('Fecha PostgreSQL:', result.rows[0].now);
    })
    .catch(error => {
        console.error('❌ Error conectando a PostgreSQL:', error.message);
    });
    app.get(
    '/api/contactos',
    verificarToken,
    verificarAdministrador,
    async (req, res) => {
    try {
        const resultado = await pool.query(
            'SELECT * FROM contactos ORDER BY id_contacto DESC'
        );

        res.json(resultado.rows);
    } catch (error) {
        console.error('Error obteniendo contactos:', error.message);

        res.status(500).json({
            error: 'Error obteniendo contactos'
        });
    }
});

// ==========================================
// ACTUALIZAR CONTACTO
// ==========================================

app.put(
    '/api/contactos/:id',
    verificarToken,
    verificarAccesoContacto,
    async (req, res) => {

    try {

        const { id } = req.params

        const {
            nombres,
            apellidos,
            correo,
            ciudad,
            estado_prospecto,
            origen
        } = req.body

        const resultado = await pool.query(
            `
            UPDATE contactos
            SET
                nombres = $1,
                apellidos = $2,
                correo = $3,
                ciudad = $4,
                estado_prospecto = $5,
                origen = $6
            WHERE id_contacto = $7
            RETURNING *
            `,
            [
                nombres,
                apellidos,
                correo || null,
                ciudad || null,
                estado_prospecto || null,
                origen || null,
                id
            ]
        )

        if (resultado.rows.length === 0) {

            return res.status(404).json({
                error: 'Contacto no encontrado'
            })
        }

        console.log(
            '✏️ Contacto actualizado:',
            resultado.rows[0].id_contacto
        )

        res.json({
            mensaje: 'Contacto actualizado correctamente',
            contacto: resultado.rows[0]
        })

    } catch (error) {

        console.error(
            '❌ Error actualizando contacto:',
            error.message
        )

        res.status(500).json({
            error: 'Error actualizando contacto'
        })
    }
})
app.post(
    '/api/contactos',
    verificarToken,
    async (req, res) => {
    try {
        const { nombres, apellidos, telefono, correo, ciudad, origen } = req.body;

        if (!telefono) {
            return res.status(400).json({
                error: 'El teléfono es obligatorio'
            });
        }

        const resultado = await pool.query(
            `INSERT INTO contactos
            (nombres, apellidos, telefono, correo, ciudad, estado_prospecto, origen)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *`,
            [
                nombres || null,
                apellidos || null,
                telefono,
                correo || null,
                ciudad || null,
                'nuevo',
                origen || 'manual'
            ]
        );

        res.status(201).json({
            mensaje: 'Contacto creado correctamente',
            contacto: resultado.rows[0]
        });

    } catch (error) {
        console.error('Error creando contacto:', error.message);

        res.status(500).json({
            error: 'Error creando contacto'
        });
    }
});
app.get(
    '/api/contactos/telefono/:telefono',
    verificarToken,
    verificarAdministrador,
    async (req, res) => {
    try {
        const { telefono } = req.params;

        const resultado = await pool.query(
            'SELECT * FROM contactos WHERE telefono = $1',
            [telefono]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({
                encontrado: false,
                mensaje: 'Contacto no encontrado'
            });
        }

        res.json({
            encontrado: true,
            contacto: resultado.rows[0]
        });

    } catch (error) {
        console.error('Error buscando contacto:', error.message);

        res.status(500).json({
            error: 'Error buscando contacto'
        });
    }
});
app.post(
    '/api/conversaciones',
    verificarToken,
    verificarAdministrador,
    async (req, res) => {
    try {
        const { id_contacto, id_numero, id_usuario_asesora } = req.body;

        if (!id_contacto || !id_numero) {
            return res.status(400).json({
                error: 'id_contacto e id_numero son obligatorios'
            });
        }

        const resultado = await pool.query(
            `INSERT INTO conversaciones
            (id_contacto, id_numero, id_usuario_asesora, estado)
            VALUES ($1, $2, $3, 'abierta')
            RETURNING *`,
            [
                id_contacto,
                id_numero,
                id_usuario_asesora || null
            ]
        );

        res.status(201).json({
            mensaje: 'Conversación creada correctamente',
            conversacion: resultado.rows[0]
        });

    } catch (error) {
        console.error('Error creando conversación:', error.message);

        res.status(500).json({
            error: 'Error creando conversación'
        });
    }
});

// ==========================================
// NUEVA CONVERSACIÓN - ADMINISTRACIÓN
// ==========================================

app.post(
    '/api/conversaciones/nueva',
    verificarToken,
    async (req, res) => {

        const idUsuario = req.usuario.id_usuario;
        const rol = req.usuario.rol;

        if (rol !== 'administracion') {
            return res.status(403).json({
                error: 'Esta función es exclusiva de Administración'
            });
        }

        const telefono = String(req.body.telefono || '')
            .replace(/\D/g, '');

        const nombres = String(req.body.nombres || '').trim();

        if (!/^51\d{9}$/.test(telefono)) {
            return res.status(400).json({
                error: 'Ingresa un número peruano válido: 51 + 9 dígitos'
            });
        }

        const cliente = await pool.connect();

        try {
            await cliente.query('BEGIN');

          
            // 1. Verificar el número de Administración
            // y que el usuario tenga acceso.
            const numero = await cliente.query(`
                SELECT n.id_numero
                FROM numeros_whatsapp n
                WHERE n.id_numero = 3
                  AND EXISTS (
                      SELECT 1
                      FROM asesoras_numeros an
                      WHERE an.id_numero = n.id_numero
                        AND an.id_usuario = $1
                  )
                LIMIT 1
            `, [idUsuario]);


            if (numero.rows.length === 0) {
                await cliente.query('ROLLBACK');

                return res.status(403).json({
                    error: 'No tienes acceso al WhatsApp de Administración'
                });
            }

            // 2. Buscar o crear contacto.
            // Se conserva el contacto compartido entre áreas.
            const contacto = await cliente.query(`
                INSERT INTO contactos (
                    telefono,
                    nombres,
                    estado_prospecto,
                    origen
                )
                VALUES ($1, $2, 'nuevo', 'manual')
                ON CONFLICT (telefono)
                DO UPDATE SET telefono = EXCLUDED.telefono
                RETURNING id_contacto, telefono, nombres
            `, [telefono, nombres || null]);

            const idContacto = contacto.rows[0].id_contacto;

            // 3. Buscar o crear conversación abierta.
            const conversacion = await cliente.query(`
                INSERT INTO conversaciones (
                    id_contacto,
                    id_numero,
                    id_usuario_asesora,
                    estado,
                    ultima_actividad
                )
                VALUES ($1, 3, $2, 'abierta', NOW())

                ON CONFLICT (id_contacto, id_numero)
                WHERE estado = 'abierta'

                DO UPDATE SET
                    ultima_actividad = conversaciones.ultima_actividad

                RETURNING
                    id_conversacion,
                    id_contacto,
                    id_numero,
                    id_usuario_asesora,
                    estado
            `, [idContacto, idUsuario]);

            const resultado = conversacion.rows[0];

            // No apropiarse de una conversación de otro usuario.
            if (
                resultado.id_usuario_asesora !== null &&
                String(resultado.id_usuario_asesora) !== String(idUsuario)
            ) {
                await cliente.query('ROLLBACK');

                return res.status(409).json({
                    error: 'La conversación ya está asignada a otro usuario'
                });
            }

            // Si estaba libre, asignarla al usuario actual.
            if (resultado.id_usuario_asesora === null) {
                await cliente.query(`
                    UPDATE conversaciones
                    SET id_usuario_asesora = $1
                    WHERE id_conversacion = $2
                      AND id_usuario_asesora IS NULL
                `, [idUsuario, resultado.id_conversacion]);
            }

            await cliente.query('COMMIT');

            return res.status(201).json({
                ok: true,
                mensaje: 'Conversación disponible en Administración',
                contacto: contacto.rows[0],
                id_conversacion: resultado.id_conversacion
            });

        } catch (error) {
            await cliente.query('ROLLBACK');

            console.error(
                'Error creando conversación administrativa:',
                error.message
            );

            return res.status(500).json({
                error: 'No se pudo crear la conversación'
            });

        } finally {
            cliente.release();
        }
    }
);

// Obtener mensajes de una conversación
app.get(
    '/api/conversaciones/:id/mensajes',
    verificarToken,
    verificarLecturaConversacion,
    async (req, res) => {
    try {
        const { id } = req.params;

        const resultado = await pool.query(
            `SELECT *
             FROM mensajes
             WHERE id_conversacion = $1
             ORDER BY fecha_envio ASC, id_mensaje ASC`,
            [id]
        );

        res.json({
            conversacion: Number(id),
            total: resultado.rows.length,
            mensajes: resultado.rows
        });

    } catch (error) {
        console.error('Error obteniendo mensajes:', error.message);

        res.status(500).json({
            error: 'Error obteniendo mensajes'
        });
    
    }
});
// Obtener bandeja de conversaciones
// Obtener bandeja de conversaciones
app.get('/api/conversaciones', verificarToken, async (req, res) => {

    try {
                const idUsuario = req.usuario.id_usuario
        const rol = req.usuario.rol

      
let condicion = `
    WHERE c.estado = 'abierta'
`;

let parametros = [];

if (rol === 'asesora' || rol === 'administracion') {

    condicion += `
        AND EXISTS (
            SELECT 1
            FROM asesoras_numeros an
            WHERE an.id_usuario = $1
              AND an.id_numero = c.id_numero
        )
        AND (
            c.id_usuario_asesora = $1
            OR c.id_usuario_asesora IS NULL
        )
    `;

    parametros = [idUsuario];

} else if (rol !== 'administrador') {

    return res.status(403).json({
        error: 'No tienes permisos para consultar conversaciones'
    });

}

        const resultado = await pool.query(`
            SELECT
                c.id_conversacion,
                c.estado,
                c.ultima_actividad,
                c.mensajes_no_leidos,

                c.id_usuario_asesora,
                
                co.id_contacto,
                co.nombres,
                co.apellidos,
                co.telefono,
                co.correo,
                co.ciudad,
                co.estado_prospecto,
                co.origen,

                n.id_numero,
                n.nombre AS nombre_numero,

                u.nombres AS asesora_nombres,
                u.apellidos AS asesora_apellidos,

                m.contenido AS ultimo_mensaje,
                m.fecha_envio AS fecha_ultimo_mensaje

            FROM conversaciones c

            INNER JOIN contactos co
                ON co.id_contacto = c.id_contacto

            INNER JOIN numeros_whatsapp n
                ON n.id_numero = c.id_numero

            LEFT JOIN usuarios u
                ON u.id_usuario = c.id_usuario_asesora

            LEFT JOIN LATERAL (
                SELECT
                    contenido,
                    fecha_envio
                FROM mensajes
                WHERE id_conversacion = c.id_conversacion
                ORDER BY
                    fecha_envio DESC,
                    id_mensaje DESC
                LIMIT 1
            ) m ON true
                        ${condicion}    
            ORDER BY COALESCE(
                m.fecha_envio,
                c.ultima_actividad,
                c.fecha_creacion
            ) DESC;
                `, parametros);

        res.json({
            total: resultado.rows.length,
            conversaciones: resultado.rows
        });

    } catch (error) {

        console.error(
            'Error obteniendo conversaciones:',
            error.message
        );

        res.status(500).json({
            error: 'Error obteniendo conversaciones'
        });
    }
});
app.post(
    '/api/conversaciones/:id/mensajes',
    verificarToken,
    
    verificarAccesoConversacion,
    async (req, res) => {
  try {
    const { id } = req.params;
    const { contenido } = req.body;

    if (!contenido || !contenido.trim()) {
      return res.status(400).json({
        error: 'El mensaje no puede estar vacío'
      });
    }

    // 1. Obtener el teléfono del contacto de esta conversación
    const conversacion = await pool.query(
  `
  SELECT
    c.id_conversacion,
    co.telefono,
    n.id_numero,
    n.nombre AS nombre_numero,
    n.meta_phone_number_id
  FROM conversaciones c

  INNER JOIN contactos co
    ON co.id_contacto = c.id_contacto

  INNER JOIN numeros_whatsapp n
    ON n.id_numero = c.id_numero

  WHERE c.id_conversacion = $1
  `,
  [id]
);

    if (conversacion.rows.length === 0) {
      return res.status(404).json({
        error: 'Conversación no encontrada'
      });
    }

    const telefono = conversacion.rows[0].telefono;
    const phoneNumberId =
  conversacion.rows[0].meta_phone_number_id;

if (!phoneNumberId) {
  return res.status(500).json({
    error:
      'El número de WhatsApp de esta conversación no tiene meta_phone_number_id configurado'
  });
}

console.log(
  '📱 Número EDUCORE:',
  conversacion.rows[0].nombre_numero
);

console.log(
  '🆔 Phone Number ID:',
  phoneNumberId
);
    // 2. Limpiar el número
    const numeroWhatsApp = String(telefono).replace(/\D/g, '');

    console.log('📤 Enviando WhatsApp a:', numeroWhatsApp);

    // 3. Enviar el mensaje mediante Meta
    const response = await fetch(
  `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${phoneNumberId}/messages`,
  {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.WHATSAPP_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: numeroWhatsApp,
      type: 'text',
      text: {
        body: contenido.trim()
      }
    })
  }
);

    const metaData = await response.json();

    console.log('📲 Respuesta de Meta:', metaData);

    // Si Meta rechaza el mensaje, no lo guardamos como enviado
    if (!response.ok) {
      return res.status(response.status).json({
        error: 'Meta rechazó el mensaje',
        detalle: metaData
      });
    }

    const metaMessageId =
      metaData.messages?.[0]?.id || null;

    // 4. Guardar mensaje en PostgreSQL
    const resultado = await pool.query(
      `
      INSERT INTO mensajes
        (
          id_conversacion,
          meta_message_id,
          direccion,
          tipo,
          contenido,
          estado
        )
      VALUES
        ($1, $2, 'saliente', 'texto', $3, 'enviado')
      RETURNING *
      `,
      [
        id,
        metaMessageId,
        contenido.trim()
      ]
    );

    // 5. Actualizar actividad de la conversación
    await pool.query(
      `
      UPDATE conversaciones
      SET ultima_actividad = CURRENT_TIMESTAMP
      WHERE id_conversacion = $1
      `,
      [id]
    );

    // 6. Responder al frontend
    res.status(201).json({
      ok: true,
      mensaje: resultado.rows[0],
      meta_message_id: metaMessageId
    });

  } catch (error) {
    console.error('❌ Error enviando mensaje:', error);

    res.status(500).json({
      error: 'Error enviando mensaje',
      detalle: error.message
    });
  }
});
// ==========================================
// TOMAR CONVERSACIÓN
// ==========================================


app.patch(
    '/api/conversaciones/:id/tomar',
    verificarToken,
    async (req, res) => {
        try {
            const { id } = req.params;
            const idUsuario = req.usuario.id_usuario;
            const rol = req.usuario.rol;

            if (!/^[1-9]\d*$/.test(String(id))) {
                return res.status(400).json({
                    error: 'ID de conversación inválido'
                });
            }

            if (!['administrador', 'asesora', 'administracion'].includes(rol)) {
                return res.status(403).json({
                    error: 'No tienes permisos para tomar conversaciones'
                });
            }

            const resultado = await pool.query(`
                UPDATE conversaciones c
                SET
                    id_usuario_asesora = $1,
                    ultima_actividad = NOW()
                WHERE c.id_conversacion = $2
                  AND c.estado = 'abierta'
                  AND c.id_usuario_asesora IS NULL
                  AND (
                      $3 = 'administrador'
                      OR EXISTS (
                          SELECT 1
                          FROM asesoras_numeros an
                          WHERE an.id_usuario = $1
                            AND an.id_numero = c.id_numero
                      )
                  )
                RETURNING
                    c.id_conversacion,
                    c.id_usuario_asesora,
                    c.id_numero;
            `, [idUsuario, id, rol]);

            if (resultado.rows.length === 0) {
                return res.status(403).json({
                    error: 'Conversación no disponible o sin autorización'
                });
            }

            return res.json({
                mensaje: 'Conversación asignada correctamente',
                conversacion: resultado.rows[0]
            });

        } catch (error) {
            console.error(
                '❌ Error tomando conversación:',
                error.message
            );

            return res.status(500).json({
                error: 'Error tomando conversación'
            });
        }
    }
);

// ==========================================
// CERRAR CONVERSACIÓN
// ==========================================

app.patch(
    '/api/conversaciones/:id/cerrar',
    verificarToken,
    verificarAccesoConversacion,
    async (req, res) => {

        try {

            const { id } = req.params

            const resultado = await pool.query(
                `
                UPDATE conversaciones
                SET
                    estado = 'cerrada',
                    ultima_actividad = CURRENT_TIMESTAMP
                WHERE id_conversacion = $1
                RETURNING
                    id_conversacion,
                    id_usuario_asesora,
                    estado;
                `,
                [id]
            )

            if (resultado.rows.length === 0) {
                return res.status(404).json({
                    error: 'Conversación no encontrada'
                })
            }

            console.log(
                '🔒 Conversación cerrada:',
                resultado.rows[0].id_conversacion
            )

            return res.json({
                ok: true,
                mensaje: 'Conversación cerrada correctamente',
                conversacion: resultado.rows[0]
            })

        } catch (error) {

            console.error(
                '❌ Error cerrando conversación:',
                error.message
            )

            return res.status(500).json({
                error: 'Error cerrando conversación'
            })
        }
    }
)
// ==========================================
// CERRAR CONVERSACIÓN
// ==========================================

app.patch(
    '/api/conversaciones/:id/cerrar',
    verificarToken,
    verificarAccesoConversacion,
    async (req, res) => {

        try {

            const { id } = req.params

            const resultado = await pool.query(
                `
                UPDATE conversaciones
                SET
                    estado = 'cerrada',
                    ultima_actividad = CURRENT_TIMESTAMP
                WHERE id_conversacion = $1
                  AND estado = 'abierta'
                RETURNING
                    id_conversacion,
                    estado,
                    id_usuario_asesora,
                    ultima_actividad
                `,
                [id]
            )

            if (resultado.rows.length === 0) {

                return res.status(409).json({
                    error:
                        'La conversación ya está cerrada o no está disponible'
                })
            }

            console.log(
                '🔒 Conversación cerrada:',
                resultado.rows[0].id_conversacion
            )

            return res.json({
                mensaje:
                    'Conversación cerrada correctamente',
                conversacion:
                    resultado.rows[0]
            })

        } catch (error) {

            console.error(
                '❌ Error cerrando conversación:',
                error.message
            )

            return res.status(500).json({
                error:
                    'Error cerrando conversación'
            })
        }
    }
)
// ==========================================
// ENVIAR IMAGEN DESDE EDUCORE A WHATSAPP
// ==========================================

app.post(
    '/api/conversaciones/:id/imagen',

    verificarToken,
    verificarAccesoConversacion,

    upload.single('imagen'),

    async (req, res) => {

        try {

            const { id } = req.params;
            const archivo = req.file;

            if (!archivo) {
                return res.status(400).json({
                    error: 'No se recibió ninguna imagen'
                });
            }

            console.log(
                '🖼️ Imagen recibida desde EDUCORE:',
                archivo.originalname
            );

            // ==================================
            // 1. OBTENER TELÉFONO
            // ==================================

            const resultadoConversacion =
                await pool.query(
                    `
                    SELECT
                        c.id_conversacion,
                        co.telefono,
                        n.id_numero,
                        n.nombre AS nombre_numero,
                        n.meta_phone_number_id
                    FROM conversaciones c

                    INNER JOIN contactos co
                        ON co.id_contacto = c.id_contacto

                    INNER JOIN numeros_whatsapp n
                        ON n.id_numero = c.id_numero

                    WHERE c.id_conversacion = $1
                    `,
                    [id]
                );

            if (
                resultadoConversacion.rows.length === 0
            ) {
                return res.status(404).json({
                    error: 'Conversación no encontrada'
                });
            }

            const numeroWhatsApp =
                String(
                    resultadoConversacion
                        .rows[0]
                        .telefono
                ).replace(/\D/g, '');

            console.log(
                '📤 Enviando imagen a:',
                numeroWhatsApp
            );
            const phoneNumberId =
                resultadoConversacion.rows[0].meta_phone_number_id;

            if (!phoneNumberId) {
                return res.status(500).json({
                    error:
                        'El número de WhatsApp de esta conversación no tiene meta_phone_number_id configurado'
                });
            }

            console.log(
                '📱 Enviando imagen desde:',
                resultadoConversacion.rows[0].nombre_numero
            );

            console.log(
                '🆔 Phone Number ID:',
                phoneNumberId
            );
            // ==================================
            // 2. SUBIR IMAGEN A META
            // ==================================

            const formData = new FormData();

            formData.append(
                'messaging_product',
                'whatsapp'
            );

            const blob = new Blob(
                [archivo.buffer],
                {
                    type: archivo.mimetype
                }
            );

            formData.append(
                'file',
                blob,
                archivo.originalname
            );

            const respuestaSubida =
                await fetch(
                    `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${phoneNumberId}/media`,
                    {
                        method: 'POST',
                        headers: {
                            Authorization:
                                `Bearer ${process.env.WHATSAPP_TOKEN}`
                        },
                        body: formData
                    }
                );

            const datosSubida =
                await respuestaSubida.json();

            console.log(
                '☁️ Respuesta subida Meta:',
                datosSubida
            );

            if (!respuestaSubida.ok) {
                return res
                    .status(respuestaSubida.status)
                    .json({
                        error:
                            'Meta rechazó la subida de la imagen',
                        detalle: datosSubida
                    });
            }

            const mediaId = datosSubida.id;

            if (!mediaId) {
                return res.status(500).json({
                    error:
                        'Meta no devolvió media_id'
                });
            }

            // ==================================
            // 3. ENVIAR IMAGEN POR WHATSAPP
            // ==================================

            const respuestaEnvio =
                await fetch(
                    `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${phoneNumberId}/messages`,
                    {
                        method: 'POST',

                        headers: {
                            Authorization:
                                `Bearer ${process.env.WHATSAPP_TOKEN}`,
                            'Content-Type':
                                'application/json'
                        },

                        body: JSON.stringify({
                            messaging_product:
                                'whatsapp',

                            recipient_type:
                                'individual',

                            to: numeroWhatsApp,

                            type: 'image',

                            image: {
                                id: mediaId
                            }
                        })
                    }
                );

            const datosEnvio =
                await respuestaEnvio.json();

            console.log(
                '📲 Respuesta envío imagen:',
                datosEnvio
            );

            if (!respuestaEnvio.ok) {
                return res
                    .status(respuestaEnvio.status)
                    .json({
                        error:
                            'Meta rechazó el envío de la imagen',
                        detalle: datosEnvio
                    });
            }

            const metaMessageId =
                datosEnvio.messages?.[0]?.id ||
                null;

            // ==================================
            // 4. GUARDAR COPIA LOCAL
            // ==================================

            let extension = 'jpg';

            if (
                archivo.mimetype.includes('png')
            ) {
                extension = 'png';

            } else if (
                archivo.mimetype.includes('webp')
            ) {
                extension = 'webp';

            } else if (
                archivo.mimetype.includes('gif')
            ) {
                extension = 'gif';
            }

            const mediaNombre =
                `${Date.now()}_${Math.random()
                    .toString(36)
                    .slice(2, 10)}.${extension}`;

            const rutaArchivo =
                path.join(
                    WHATSAPP_UPLOADS_DIR,
                    mediaNombre
                );

            fs.writeFileSync(
                rutaArchivo,
                archivo.buffer
            );

            const mediaUrl =
                `/uploads/whatsapp/${mediaNombre}`;

            // ==================================
            // 5. GUARDAR EN POSTGRESQL
            // ==================================

            const resultadoMensaje =
                await pool.query(
                    `
                    INSERT INTO mensajes
                    (
                        id_conversacion,
                        meta_message_id,
                        direccion,
                        tipo,
                        contenido,
                        estado,
                        media_id,
                        media_url,
                        media_mime_type,
                        media_nombre
                    )
                    VALUES
                    (
                        $1,
                        $2,
                        'saliente',
                        'imagen',
                        '',
                        'enviado',
                        $3,
                        $4,
                        $5,
                        $6
                    )
                    RETURNING *
                    `,
                    [
                        id,
                        metaMessageId,
                        mediaId,
                        mediaUrl,
                        archivo.mimetype,
                        mediaNombre
                    ]
                );

            // ==================================
            // 6. ACTUALIZAR CONVERSACIÓN
            // ==================================

            await pool.query(
                `
                UPDATE conversaciones
                SET ultima_actividad =
                    CURRENT_TIMESTAMP
                WHERE id_conversacion = $1
                `,
                [id]
            );

            console.log(
                '✅ Imagen enviada y guardada en EDUCORE'
            );

            return res.status(201).json({
                ok: true,
                mensaje:
                    resultadoMensaje.rows[0]
            });

        } catch (error) {

            console.error(
                '❌ Error enviando imagen:',
                error
            );

            return res.status(500).json({
                error:
                    'Error enviando imagen',
                detalle: error.message
            });
        }
    }
);
// ==========================================
// ENVIAR DOCUMENTO DESDE EDUCORE A WHATSAPP
// ==========================================

app.post(
    '/api/conversaciones/:id/documento',

    verificarToken,
    verificarAccesoConversacion,

    upload.single('documento'),

    async (req, res) => {

        try {

            const { id } = req.params;
            const archivo = req.file;

            if (!archivo) {
                return res.status(400).json({
                    error: 'No se recibió ningún documento'
                });
            }

            console.log(
                '📄 Documento recibido desde EDUCORE:',
                archivo.originalname
            );

            // ==================================
            // 1. OBTENER TELÉFONO
            // ==================================

            const resultadoConversacion =
                await pool.query(
                    `
                    SELECT
                        c.id_conversacion,
                        co.telefono,
                        n.id_numero,
                        n.nombre AS nombre_numero,
                        n.meta_phone_number_id
                    FROM conversaciones c

                    INNER JOIN contactos co
                        ON co.id_contacto = c.id_contacto

                    INNER JOIN numeros_whatsapp n
                        ON n.id_numero = c.id_numero

                    WHERE c.id_conversacion = $1
                    `,
                    [id]
                );

            if (resultadoConversacion.rows.length === 0) {
                return res.status(404).json({
                    error: 'Conversación no encontrada'
                });
            }

            const numeroWhatsApp =
                String(
                    resultadoConversacion.rows[0].telefono
                ).replace(/\D/g, '');

            console.log(
                '📤 Enviando documento a:',
                numeroWhatsApp
            );
            const phoneNumberId =
                resultadoConversacion.rows[0].meta_phone_number_id;

            if (!phoneNumberId) {
                return res.status(500).json({
                    error:
                        'El número de WhatsApp de esta conversación no tiene meta_phone_number_id configurado'
                });
            }

            console.log(
                '📱 Enviando documento desde:',
                resultadoConversacion.rows[0].nombre_numero
            );

            console.log(
                '🆔 Phone Number ID:',
                phoneNumberId
            );
            // ==================================
            // 2. SUBIR DOCUMENTO A META
            // ==================================

            const formData = new FormData();

            formData.append(
                'messaging_product',
                'whatsapp'
            );

            const blob = new Blob(
                [archivo.buffer],
                {
                    type: archivo.mimetype
                }
            );

            formData.append(
                'file',
                blob,
                archivo.originalname
            );

            const respuestaSubida =
                await fetch(
                    `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${phoneNumberId}/media`,
                    {
                        method: 'POST',
                        headers: {
                            Authorization:
                                `Bearer ${process.env.WHATSAPP_TOKEN}`
                        },
                        body: formData
                    }
                );

            const datosSubida =
                await respuestaSubida.json();

            console.log(
                '☁️ Respuesta subida documento:',
                datosSubida
            );

            if (!respuestaSubida.ok) {
                return res
                    .status(respuestaSubida.status)
                    .json({
                        error:
                            'Meta rechazó la subida del documento',
                        detalle: datosSubida
                    });
            }

            const mediaId = datosSubida.id;

            if (!mediaId) {
                return res.status(500).json({
                    error: 'Meta no devolvió media_id'
                });
            }

            // ==================================
            // 3. ENVIAR DOCUMENTO POR WHATSAPP
            // ==================================

            const respuestaEnvio =
                await fetch(
                    `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${phoneNumberId}/messages`,
                    {
                        method: 'POST',

                        headers: {
                            Authorization:
                                `Bearer ${process.env.WHATSAPP_TOKEN}`,
                            'Content-Type':
                                'application/json'
                        },

                        body: JSON.stringify({
                            messaging_product: 'whatsapp',
                            recipient_type: 'individual',
                            to: numeroWhatsApp,
                            type: 'document',

                            document: {
                                id: mediaId,
                                filename: archivo.originalname
                            }
                        })
                    }
                );

            const datosEnvio =
                await respuestaEnvio.json();

            console.log(
                '📲 Respuesta envío documento:',
                datosEnvio
            );

            if (!respuestaEnvio.ok) {
                return res
                    .status(respuestaEnvio.status)
                    .json({
                        error:
                            'Meta rechazó el envío del documento',
                        detalle: datosEnvio
                    });
            }

            const metaMessageId =
                datosEnvio.messages?.[0]?.id || null;

            // ==================================
            // 4. GUARDAR COPIA LOCAL
            // ==================================

            const extension =
                path.extname(archivo.originalname) ||
                '';

            const nombreFisico =
                `${Date.now()}_${Math.random()
                    .toString(36)
                    .slice(2, 10)}${extension}`;

            const rutaArchivo =
                path.join(
                    WHATSAPP_UPLOADS_DIR,
                    nombreFisico
                );

            fs.writeFileSync(
                rutaArchivo,
                archivo.buffer
            );

            const mediaUrl =
                `/uploads/whatsapp/${nombreFisico}`;

            // ==================================
            // 5. GUARDAR EN POSTGRESQL
            // ==================================

            const resultadoMensaje =
                await pool.query(
                    `
                    INSERT INTO mensajes
                    (
                        id_conversacion,
                        meta_message_id,
                        direccion,
                        tipo,
                        contenido,
                        estado,
                        media_id,
                        media_url,
                        media_mime_type,
                        media_nombre
                    )
                    VALUES
                    (
                        $1,
                        $2,
                        'saliente',
                        'documento',
                        '',
                        'enviado',
                        $3,
                        $4,
                        $5,
                        $6
                    )
                    RETURNING *
                    `,
                    [
                        id,
                        metaMessageId,
                        mediaId,
                        mediaUrl,
                        archivo.mimetype,
                        archivo.originalname
                    ]
                );

            // ==================================
            // 6. ACTUALIZAR CONVERSACIÓN
            // ==================================

            await pool.query(
                `
                UPDATE conversaciones
                SET ultima_actividad = CURRENT_TIMESTAMP
                WHERE id_conversacion = $1
                `,
                [id]
            );

            console.log(
                '✅ Documento enviado y guardado en EDUCORE:',
                archivo.originalname
            );

            return res.status(201).json({
                ok: true,
                mensaje: resultadoMensaje.rows[0]
            });

        } catch (error) {

            console.error(
                '❌ Error enviando documento:',
                error
            );

            return res.status(500).json({
                error: 'Error enviando documento',
                detalle: error.message
            });
        }
    }
);
// ==========================================
// ENVIAR AUDIO DESDE EDUCORE A WHATSAPP
// ==========================================

app.post(
    '/api/conversaciones/:id/audio',
    verificarToken,
    verificarAccesoConversacion,
    upload.single('audio'),
    async (req, res) => {

        try {

            const { id } = req.params;
            const archivo = req.file;

            if (!archivo) {
                return res.status(400).json({
                    error: 'No se recibió ningún audio'
                });
            }

            console.log(
                '🎙️ Audio recibido desde EDUCORE:',
                archivo.originalname
            );

            console.log(
                '🎵 MIME:',
                archivo.mimetype
            );

            // ==================================
            // 1. OBTENER TELÉFONO
            // ==================================

            const resultadoConversacion =
                await pool.query(
                    `
                                        SELECT
                        c.id_conversacion,
                        co.telefono,
                        n.id_numero,
                        n.nombre AS nombre_numero,
                        n.meta_phone_number_id
                    FROM conversaciones c

                    INNER JOIN contactos co
                        ON co.id_contacto = c.id_contacto

                    INNER JOIN numeros_whatsapp n
                        ON n.id_numero = c.id_numero

                    WHERE c.id_conversacion = $1
                    `,
                    [id]
                );

            if (
                resultadoConversacion.rows.length === 0
            ) {
                return res.status(404).json({
                    error: 'Conversación no encontrada'
                });
            }

            const numeroWhatsApp =
                String(
                    resultadoConversacion
                        .rows[0]
                        .telefono
                ).replace(/\D/g, '');

            console.log(
                '📤 Enviando audio a:',
                numeroWhatsApp
            );
            const phoneNumberId =
                resultadoConversacion.rows[0].meta_phone_number_id;

            if (!phoneNumberId) {
                return res.status(500).json({
                    error:
                        'El número de WhatsApp de esta conversación no tiene meta_phone_number_id configurado'
                });
            }

            console.log(
                '📱 Enviando audio desde:',
                resultadoConversacion.rows[0].nombre_numero
            );

            console.log(
                '🆔 Phone Number ID:',
                phoneNumberId
            );
            // ==================================
            // 2. SUBIR AUDIO A META
            // ==================================
            // Chrome graba normalmente en WebM.
// WhatsApp Cloud API no acepta audio/webm,
// así que lo convertimos a OGG + Opus.

let bufferParaMeta = archivo.buffer;
let mimeParaMeta = archivo.mimetype;
let nombreParaMeta = archivo.originalname;
let audioConvertido = null;

if (
    archivo.mimetype.includes('webm')
) {

    console.log(
        '🔄 Convirtiendo WebM → OGG/Opus...'
    );

    audioConvertido =
        await convertirAudioAOgg(
            archivo.buffer
        );

    bufferParaMeta =
        audioConvertido.buffer;

    mimeParaMeta =
        'audio/ogg';

    nombreParaMeta =
        audioConvertido.nombre;

    console.log(
        '✅ Audio convertido:',
        nombreParaMeta
    );
    
}

            const formData = new FormData();

            formData.append(
                'messaging_product',
                'whatsapp'
            );

            const blob = new Blob(
    [bufferParaMeta],
    {
        type: mimeParaMeta
    }
);

            formData.append(
    'file',
    blob,
    nombreParaMeta
);

            const respuestaSubida =
                await fetch(
                    `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${phoneNumberId}/media`,
                    {
                        method: 'POST',

                        headers: {
                            Authorization:
                                `Bearer ${process.env.WHATSAPP_TOKEN}`
                        },

                        body: formData
                    }
                );

            const datosSubida =
                await respuestaSubida.json();

            console.log(
                '☁️ Respuesta subida audio:',
                datosSubida
            );

            if (!respuestaSubida.ok) {

                return res
                    .status(respuestaSubida.status)
                    .json({
                        error:
                            'Meta rechazó la subida del audio',
                        detalle: datosSubida
                    });
            }

            const mediaId =
                datosSubida.id;

            if (!mediaId) {
                return res.status(500).json({
                    error:
                        'Meta no devolvió media_id'
                });
            }

            // ==================================
            // 3. ENVIAR AUDIO POR WHATSAPP
            // ==================================

            const respuestaEnvio =
                await fetch(
                    `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${phoneNumberId}/messages`,
                    {
                        method: 'POST',

                        headers: {
                            Authorization:
                                `Bearer ${process.env.WHATSAPP_TOKEN}`,

                            'Content-Type':
                                'application/json'
                        },

                        body: JSON.stringify({

                            messaging_product:
                                'whatsapp',

                            recipient_type:
                                'individual',

                            to: numeroWhatsApp,

                            type: 'audio',

                            audio: {
                                id: mediaId
                            }
                        })
                    }
                );

            const datosEnvio =
                await respuestaEnvio.json();

            console.log(
                '📲 Respuesta envío audio:',
                datosEnvio
            );

            if (!respuestaEnvio.ok) {

                return res
                    .status(respuestaEnvio.status)
                    .json({
                        error:
                            'Meta rechazó el envío del audio',
                        detalle: datosEnvio
                    });
            }

            const metaMessageId =
                datosEnvio.messages?.[0]?.id ||
                null;

            // ==================================
            // 4. DETERMINAR EXTENSIÓN
            // ==================================

            let extension = 'ogg';

            if (
                archivo.mimetype.includes('webm')
            ) {
                extension = 'webm';

            } else if (
                archivo.mimetype.includes('mpeg')
            ) {
                extension = 'mp3';

            } else if (
                archivo.mimetype.includes('mp4')
            ) {
                extension = 'm4a';

            } else if (
                archivo.mimetype.includes('aac')
            ) {
                extension = 'aac';

            } else if (
                archivo.mimetype.includes('wav')
            ) {
                extension = 'wav';

            } else if (
                archivo.mimetype.includes('ogg')
            ) {
                extension = 'ogg';
            }

            // ==================================
            // 5. GUARDAR COPIA LOCAL
            // ==================================

            const mediaNombre =
                `${Date.now()}_${Math.random()
                    .toString(36)
                    .slice(2, 10)}.${extension}`;

            const rutaArchivo =
                path.join(
                    WHATSAPP_UPLOADS_DIR,
                    mediaNombre
                );

            fs.writeFileSync(
                rutaArchivo,
                archivo.buffer
            );

            const mediaUrl =
                `/uploads/whatsapp/${mediaNombre}`;

            // ==================================
            // 6. GUARDAR EN POSTGRESQL
            // ==================================

            const resultadoMensaje =
                await pool.query(
                    `
                    INSERT INTO mensajes
                    (
                        id_conversacion,
                        meta_message_id,
                        direccion,
                        tipo,
                        contenido,
                        estado,
                        media_id,
                        media_url,
                        media_mime_type,
                        media_nombre
                    )

                    VALUES
                    (
                        $1,
                        $2,
                        'saliente',
                        'audio',
                        '',
                        'enviado',
                        $3,
                        $4,
                        $5,
                        $6
                    )

                    RETURNING *
                    `,
                    [
                        id,
                        metaMessageId,
                        mediaId,
                        mediaUrl,
                        archivo.mimetype,
                        mediaNombre
                    ]
                );

            // ==================================
            // 7. ACTUALIZAR CONVERSACIÓN
            // ==================================

            await pool.query(
                `
                UPDATE conversaciones

                SET ultima_actividad =
                    CURRENT_TIMESTAMP

                WHERE id_conversacion = $1
                `,
                [id]
            );

            console.log(
                '✅ Audio enviado y guardado en EDUCORE'
            );

            return res.status(201).json({
                ok: true,
                mensaje:
                    resultadoMensaje.rows[0]
            });

        } catch (error) {

            console.error(
                '❌ Error enviando audio:',
                error
            );

            return res.status(500).json({
                error:
                    'Error enviando audio',

                detalle:
                    error.message
            });
        }
    }
);
// ==========================================
// ASIGNAR ASESORA A CONVERSACIÓN
// ==========================================
// ==========================================
// LOGIN DE USUARIOS
// ==========================================

app.post('/api/auth/login', async (req, res) => {

    try {

        const { correo, password } = req.body

        if (!correo || !password) {
            return res.status(400).json({
                error: 'Correo y contraseña son obligatorios'
            })
        }

        const resultado = await pool.query(`
            SELECT
                id_usuario,
                nombres,
                apellidos,
                correo,
                password_hash,
                rol,
                estado
            FROM usuarios
            WHERE LOWER(correo) = LOWER($1)
            LIMIT 1;
        `, [correo.trim()])

        if (resultado.rows.length === 0) {
            return res.status(401).json({
                error: 'Correo o contraseña incorrectos'
            })
        }

        const usuario = resultado.rows[0]

        if (!usuario.estado) {
            return res.status(403).json({
                error: 'Usuario desactivado'
            })
        }

        const passwordCorrecto = await bcrypt.compare(
            password,
            usuario.password_hash
        )

        if (!passwordCorrecto) {
            return res.status(401).json({
                error: 'Correo o contraseña incorrectos'
            })
        }

        const token = jwt.sign(
            {
                id_usuario: usuario.id_usuario,
                rol: usuario.rol
            },
            process.env.JWT_SECRET,
            {
                expiresIn: '8h'
            }
        )

        res.json({
            mensaje: 'Inicio de sesión correcto',

            token,

            usuario: {
                id_usuario: usuario.id_usuario,
                nombres: usuario.nombres,
                apellidos: usuario.apellidos,
                correo: usuario.correo,
                rol: usuario.rol
            }
        })

    } catch (error) {

        console.error(
            '❌ Error iniciando sesión:',
            error.message
        )

        res.status(500).json({
            error: 'Error interno del servidor'
        })
    }
})

// ==========================================
// COMPROBAR SESIÓN
// ==========================================

app.get(
    '/api/auth/me',
    verificarToken,
    async (req, res) => {

        try {

            const resultado = await pool.query(`
                SELECT
                    id_usuario,
                    nombres,
                    apellidos,
                    correo,
                    rol,
                    estado
                FROM usuarios
                WHERE id_usuario = $1
                LIMIT 1;
            `, [req.usuario.id_usuario])

            if (resultado.rows.length === 0) {
                return res.status(404).json({
                    error: 'Usuario no encontrado'
                })
            }

            const usuario = resultado.rows[0]

            if (!usuario.estado) {
                return res.status(403).json({
                    error: 'Usuario desactivado'
                })
            }

            res.json({
                usuario
            })

        } catch (error) {

            console.error(
                '❌ Error verificando sesión:',
                error.message
            )

            res.status(500).json({
                error: 'Error interno del servidor'
            })
        }
    }
)

app.put(
    '/api/conversaciones/:id/asignar',
    verificarToken,
    verificarAdministrador,
    async (req, res) => {
        try {
            const { id } = req.params;
            const { id_usuario_asesora } = req.body;

            if (!/^[1-9]\d*$/.test(String(id))) {
                return res.status(400).json({
                    error: 'ID de conversación inválido'
                });
            }

            const idAsignado =
                id_usuario_asesora === null ||
                id_usuario_asesora === undefined ||
                id_usuario_asesora === ''
                    ? null
                    : id_usuario_asesora;

            if (
                idAsignado !== null &&
                !/^[1-9]\d*$/.test(String(idAsignado))
            ) {
                return res.status(400).json({
                    error: 'ID de usuario inválido'
                });
            }

            const resultado = await pool.query(`
                UPDATE conversaciones c
                SET id_usuario_asesora = $1
                WHERE c.id_conversacion = $2
                  AND (
                      $1::bigint IS NULL
                      OR EXISTS (
                          SELECT 1
                          FROM usuarios u
                          INNER JOIN asesoras_numeros an
                              ON an.id_usuario = u.id_usuario
                          WHERE u.id_usuario = $1
                            AND u.estado = TRUE
                            AND u.rol IN ('asesora', 'administracion')
                            AND an.id_numero = c.id_numero
                      )
                  )
                RETURNING
                    c.id_conversacion,
                    c.id_usuario_asesora,
                    c.id_numero;
            `, [idAsignado, id]);

            if (resultado.rows.length === 0) {
                return res.status(403).json({
                    error: 'Conversación inexistente o asignación no autorizada'
                });
            }

            return res.json({
                mensaje: 'Conversación asignada correctamente',
                conversacion: resultado.rows[0]
            });

        } catch (error) {
            console.error(
                '❌ Error asignando conversación:',
                error.message
            );

            return res.status(500).json({
                error: 'Error asignando conversación'
            });
        }
    }
);

// Marcar conversación como leída
app.patch(
    '/api/conversaciones/:id/leida',
    verificarToken,
    verificarAccesoConversacion,
    async (req, res) => {
    try {
        const { id } = req.params;

        const resultado = await pool.query(
            `
            UPDATE conversaciones
            SET mensajes_no_leidos = 0
            WHERE id_conversacion = $1
            RETURNING id_conversacion, mensajes_no_leidos
            `,
            [id]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({
                error: 'Conversación no encontrada'
            });
        }

        res.json({
            mensaje: 'Conversación marcada como leída',
            conversacion: resultado.rows[0]
        });

    } catch (error) {
        console.error(
            'Error marcando conversación como leída:',
            error.message
        );

        res.status(500).json({
            error: 'Error marcando conversación como leída'
        });
    }
});
// Recibir mensaje entrante
app.post(
    '/api/conversaciones/:id/mensajes/entrante',
    verificarToken,
    verificarAdministrador,
    async (req, res) => {
    const client = await pool.connect();

    try {
        const { id } = req.params;
        const { contenido } = req.body;

        if (!contenido || !contenido.trim()) {
            return res.status(400).json({
                error: 'El mensaje no puede estar vacío'
            });
        }

        await client.query('BEGIN');

        // Guardar mensaje entrante
        const resultadoMensaje = await client.query(
            `
            INSERT INTO mensajes
                (id_conversacion, direccion, tipo, contenido, estado)
            VALUES
                ($1, 'entrante', 'texto', $2, 'recibido')
            RETURNING *
            `,
            [id, contenido.trim()]
        );

        // Actualizar conversación y aumentar no leídos
        const resultadoConversacion = await client.query(
            `
            UPDATE conversaciones
            SET
                mensajes_no_leidos = mensajes_no_leidos + 1,
                ultima_actividad = CURRENT_TIMESTAMP
            WHERE id_conversacion = $1
            RETURNING id_conversacion, mensajes_no_leidos
            `,
            [id]
        );

        if (resultadoConversacion.rows.length === 0) {
            await client.query('ROLLBACK');

            return res.status(404).json({
                error: 'Conversación no encontrada'
            });
        }

        await client.query('COMMIT');

        res.status(201).json({
            mensaje: resultadoMensaje.rows[0],
            mensajes_no_leidos:
                resultadoConversacion.rows[0].mensajes_no_leidos
        });

    } catch (error) {
        await client.query('ROLLBACK');

        console.error(
            'Error recibiendo mensaje entrante:',
            error.message
        );

        res.status(500).json({
            error: 'Error recibiendo mensaje entrante'
        });
    } finally {
        client.release();
    }
});
// ==========================================
// WHATSAPP - VERIFICACIÓN DEL WEBHOOK
// ==========================================

const WHATSAPP_VERIFY_TOKEN = 'educore_webhook_2026';

app.get('/api/webhooks/whatsapp', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    console.log('Verificación de webhook recibida');

    if (
        mode === 'subscribe' &&
        token === WHATSAPP_VERIFY_TOKEN
    ) {
        console.log('✅ Webhook de WhatsApp verificado');

        return res.status(200).send(challenge);
    }

    console.log('❌ Token de verificación incorrecto');

    return res.sendStatus(403);
});
// ==========================================
// WHATSAPP - RECIBIR EVENTOS
// ==========================================

app.post('/api/webhooks/whatsapp', async (req, res) => {
    try {
        const body = req.body;

        console.log('📩 Evento recibido desde WhatsApp');
        console.log(JSON.stringify(body, null, 2));

        // Respondemos inmediatamente a Meta
        res.sendStatus(200);

    } catch (error) {

        console.error(
            '❌ Error procesando webhook de WhatsApp:',
            error.message
        );

        res.sendStatus(500);
    }
});


// ==========================================
// OBTENER ASESORAS ACTIVAS
// ==========================================

app.get(
    '/api/usuarios/asesoras',
    verificarToken,
    verificarAdministrador,
    async (req, res) => {

    try {

        const resultado = await pool.query(`
            SELECT
                id_usuario,
                nombres,
                apellidos,
                correo
            FROM usuarios
            WHERE rol = 'asesora'
              AND estado = TRUE
            ORDER BY nombres, apellidos;
        `);

        res.json({
            total: resultado.rows.length,
            asesoras: resultado.rows
        });

    } catch (error) {

        console.error(
            '❌ Error obteniendo asesoras:',
            error.message
        );

        res.status(500).json({
            error: 'Error obteniendo asesoras'
        });
    }
});
// ==========================================
// WEBHOOK DE WHATSAPP - VERIFICACIÓN DE META
// ==========================================

app.get('/webhook', (req, res) => {
    const modo = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    const VERIFY_TOKEN = 'educore_webhook_2026';

    if (modo === 'subscribe' && token === VERIFY_TOKEN) {
        console.log('✅ Webhook de WhatsApp verificado correctamente');
        return res.status(200).send(challenge);
    }

    console.log('❌ Error verificando webhook');
    return res.sendStatus(403);
});
// ==========================================
// WEBHOOK DE WHATSAPP - RECIBIR EVENTOS
// ==========================================


app.post('/webhook', async (req, res) => {
    try {
        console.log('📩 Webhook recibido desde WhatsApp')


        const body = req.body

        if (body.object !== 'whatsapp_business_account') {
            console.log('Evento ignorado:', body.object)
            return
        }

        const entradas = body.entry || []

        for (const entrada of entradas) {
            const cambios = entrada.changes || []

            for (const cambio of cambios) {
                const value = cambio.value || {}

                // ==========================================
                // ESTADOS DE MENSAJES
                // ==========================================

                if (value.statuses) {
                    for (const status of value.statuses) {
                        console.log(
                            '📊 Estado recibido:',
                            status.status
                        )

                        let estadoEducore

                        switch (status.status) {
                            case 'sent':
                                estadoEducore = 'enviado'
                                break

                            case 'delivered':
                                estadoEducore = 'entregado'
                                break

                            case 'read':
                                estadoEducore = 'leido'
                                break

                            case 'failed':
    estadoEducore = 'fallido'

    console.log('❌ MENSAJE RECHAZADO POR META')

    if (status.errors && status.errors.length > 0) {
        for (const errorMeta of status.errors) {
            console.log('🔴 Código:', errorMeta.code)
            console.log('🔴 Motivo:', errorMeta.title)
            console.log('🔴 Detalle:', errorMeta.message)
            console.log(
                '🔴 Información adicional:',
                JSON.stringify(errorMeta.error_data || {})
            )
        }
    } else {
        console.log('⚠️ Meta no proporcionó detalles del fallo')
    }

    break

                            default:
                                console.log(
                                    `⚠️ Estado no reconocido: ${status.status}`
                                )
                                continue
                        }

                        if (!status.id) {
                            continue
                        }

                        const resultadoEstado =
                            await pool.query(
                                `
                                UPDATE mensajes
                                SET estado = $1
                                WHERE meta_message_id = $2
                                RETURNING id_mensaje
                                `,
                                [
                                    estadoEducore,
                                    status.id
                                ]
                            )

                        if (
                            resultadoEstado.rows.length > 0
                        ) {
                            console.log(
                                `✅ Estado actualizado: ${estadoEducore}`
                            )
                        } else {
                            console.log(
                                `⚠️ Mensaje no encontrado para estado: ${status.id}`
                            )
                        }
                    }
                }

                // Si solamente era un evento de estado
                if (!value.messages) {
                    continue
                }

                const contactosMeta =
                    value.contacts || []

                for (const mensaje of value.messages) {

                    console.log(
                        '📨 Mensaje recibido:',
                        mensaje
                    )

                    const telefono = mensaje.from

                    if (!telefono) {
                        continue
                    }

                    // ==========================================
                    // PROCESAR TIPO DE MENSAJE
                    // ==========================================

                    let tipoMensaje = null
                    let contenido = null
                    let mediaId = null
                    let mediaUrl = null
                    let mediaMimeType = null
                    let mediaNombre = null

                    // ==========================================
                    // TEXTO
                    // ==========================================

                    if (mensaje.type === 'text') {

                        tipoMensaje = 'texto'
                        contenido = mensaje.text?.body

                        if (!contenido) {
                            continue
                        }

                    // ==========================================
                    // IMAGEN
                    // ==========================================

                    } else if (mensaje.type === 'image') {

                        tipoMensaje = 'imagen'

                        mediaId = mensaje.image?.id || null

                        mediaMimeType =
                            mensaje.image?.mime_type ||
                            'image/jpeg'

                        contenido =
                            mensaje.image?.caption ||
                            ''

                        if (!mediaId) {
                            console.log(
                                '⚠️ Imagen sin media_id'
                            )
                            continue
                        }

                        console.log('📷 Imagen recibida')
                        console.log(
                            '🆔 Media ID:',
                            mediaId
                        )

                        try {

                            // ==================================
                            // OBTENER URL DE META
                            // ==================================

                            let urlTemporal =
                                mensaje.image?.url ||
                                null

                            // Algunos webhooks ya traen URL.
                            // Si no viene, la solicitamos a Meta.
                            if (!urlTemporal) {

                                const mediaResponse =
                                    await fetch(
                                        `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${mediaId}`,
                                        {
                                            method: 'GET',
                                            headers: {
                                                Authorization:
                                                    `Bearer ${process.env.WHATSAPP_TOKEN}`
                                            }
                                        }
                                    )

                                const mediaData =
                                    await mediaResponse.json()

                                if (!mediaResponse.ok) {
                                    console.log(
                                        '❌ Meta rechazó consulta de multimedia:',
                                        mediaData
                                    )
                                    continue
                                }

                                urlTemporal =
                                    mediaData.url

                                if (mediaData.mime_type) {
                                    mediaMimeType =
                                        mediaData.mime_type
                                }
                            }

                            if (!urlTemporal) {
                                console.log(
                                    '❌ No se obtuvo URL de la imagen'
                                )
                                continue
                            }

                            // ==================================
                            // DESCARGAR IMAGEN
                            // ==================================

                            const downloadResponse =
                                await fetch(
                                    urlTemporal,
                                    {
                                        method: 'GET',
                                        headers: {
                                            Authorization:
                                                `Bearer ${process.env.WHATSAPP_TOKEN}`
                                        }
                                    }
                                )

                            if (!downloadResponse.ok) {
                                console.log(
                                    '❌ No se pudo descargar la imagen:',
                                    downloadResponse.status
                                )
                                continue
                            }

                            const arrayBuffer =
                                await downloadResponse.arrayBuffer()

                            const buffer =
                                Buffer.from(arrayBuffer)

                            // ==================================
                            // EXTENSIÓN
                            // ==================================

                            let extension = 'jpg'

                            if (
                                mediaMimeType.includes('png')
                            ) {
                                extension = 'png'
                            } else if (
                                mediaMimeType.includes('webp')
                            ) {
                                extension = 'webp'
                            } else if (
                                mediaMimeType.includes('gif')
                            ) {
                                extension = 'gif'
                            } else if (
                                mediaMimeType.includes('jpeg')
                            ) {
                                extension = 'jpg'
                            }

                            // Evitamos usar caracteres del
                            // media_id en el nombre físico.
                            mediaNombre =
                                `${Date.now()}_${Math.random()
                                    .toString(36)
                                    .slice(2, 10)}.${extension}`

                            const rutaArchivo =
                                path.join(
                                    WHATSAPP_UPLOADS_DIR,
                                    mediaNombre
                                )

                            fs.writeFileSync(
                                rutaArchivo,
                                buffer
                            )

                            mediaUrl =
                                `/uploads/whatsapp/${mediaNombre}`

                            console.log(
                                '✅ Imagen descargada:',
                                mediaUrl
                            )

                        } catch (errorMedia) {

                            console.error(
                                '❌ Error descargando imagen:',
                                errorMedia.message
                            )

                            continue
                        }

                   
} else if (mensaje.type === 'audio') {

    tipoMensaje = 'audio'
    contenido = ''

    mediaId = mensaje.audio?.id || null

    mediaMimeType =
        mensaje.audio?.mime_type ||
        'audio/ogg'

    if (!mediaId) {
        console.log(
            '⚠️ Audio recibido sin media_id'
        )
        continue
    }

    console.log('🎙️ Audio recibido')
    console.log(
        '🆔 Media ID:',
        mediaId
    )

    try {

        // ==================================
        // OBTENER URL DEL AUDIO DESDE META
        // ==================================

        const mediaResponse =
            await fetch(
                `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${mediaId}`,
                {
                    method: 'GET',
                    headers: {
                        Authorization:
                            `Bearer ${process.env.WHATSAPP_TOKEN}`
                    }
                }
            )

        const mediaData =
            await mediaResponse.json()

        if (!mediaResponse.ok) {

            console.log(
                '❌ Meta rechazó consulta del audio:',
                mediaData
            )

            continue
        }

        const urlTemporal =
            mediaData.url

        if (mediaData.mime_type) {
            mediaMimeType =
                mediaData.mime_type
        }

        if (!urlTemporal) {

            console.log(
                '❌ Meta no devolvió URL para el audio'
            )

            continue
        }

        // ==================================
        // DESCARGAR AUDIO
        // ==================================

        const downloadResponse =
            await fetch(
                urlTemporal,
                {
                    method: 'GET',
                    headers: {
                        Authorization:
                            `Bearer ${process.env.WHATSAPP_TOKEN}`
                    }
                }
            )

        if (!downloadResponse.ok) {

            console.log(
                '❌ No se pudo descargar el audio:',
                downloadResponse.status
            )

            continue
        }

        const arrayBuffer =
            await downloadResponse.arrayBuffer()

        const buffer =
            Buffer.from(arrayBuffer)

        // ==================================
        // DETERMINAR EXTENSIÓN
        // ==================================

        let extension = 'ogg'

        if (
            mediaMimeType.includes('mpeg')
        ) {
            extension = 'mp3'

        } else if (
            mediaMimeType.includes('mp4')
        ) {
            extension = 'm4a'

        } else if (
            mediaMimeType.includes('aac')
        ) {
            extension = 'aac'

        } else if (
            mediaMimeType.includes('wav')
        ) {
            extension = 'wav'

        } else if (
            mediaMimeType.includes('ogg')
        ) {
            extension = 'ogg'
        }

        // ==================================
        // CREAR NOMBRE DEL ARCHIVO
        // ==================================

        mediaNombre =
            `${Date.now()}_${Math.random()
                .toString(36)
                .slice(2, 10)}.${extension}`

        const rutaArchivo =
            path.join(
                WHATSAPP_UPLOADS_DIR,
                mediaNombre
            )

        // ==================================
        // GUARDAR AUDIO
        // ==================================

        fs.writeFileSync(
            rutaArchivo,
            buffer
        )

        mediaUrl =
            `/uploads/whatsapp/${mediaNombre}`

        console.log(
            '✅ Audio descargado:',
            mediaUrl
        )

    } catch (errorMedia) {

        console.error(
            '❌ Error descargando audio:',
            errorMedia.message
        )

        continue
    }    
    
                    // ==========================================
// DOCUMENTOS / PDF
// ==========================================

} else if (mensaje.type === 'document') {

    tipoMensaje = 'documento'
    contenido = mensaje.document?.caption || ''

    mediaId = mensaje.document?.id || null

    mediaMimeType =
        mensaje.document?.mime_type ||
        'application/octet-stream'

    const nombreOriginal =
        mensaje.document?.filename ||
        'documento'

    if (!mediaId) {
        console.log(
            '⚠️ Documento recibido sin media_id'
        )
        continue
    }

    console.log('📄 Documento recibido')
    console.log('🆔 Media ID:', mediaId)
    console.log('📎 Nombre:', nombreOriginal)
    console.log('📦 MIME:', mediaMimeType)

    try {

        // ==================================
        // OBTENER URL DESDE META
        // ==================================

        const mediaResponse = await fetch(
            `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${mediaId}`,
            {
                method: 'GET',
                headers: {
                    Authorization:
                        `Bearer ${process.env.WHATSAPP_TOKEN}`
                }
            }
        )

        const mediaData =
            await mediaResponse.json()

        if (!mediaResponse.ok) {
            console.log(
                '❌ Meta rechazó consulta del documento:',
                mediaData
            )
            continue
        }

        const urlTemporal = mediaData.url

        if (mediaData.mime_type) {
            mediaMimeType = mediaData.mime_type
        }

        if (!urlTemporal) {
            console.log(
                '❌ Meta no devolvió URL para el documento'
            )
            continue
        }

        // ==================================
        // DESCARGAR DOCUMENTO
        // ==================================

        const downloadResponse = await fetch(
            urlTemporal,
            {
                method: 'GET',
                headers: {
                    Authorization:
                        `Bearer ${process.env.WHATSAPP_TOKEN}`
                }
            }
        )

        if (!downloadResponse.ok) {
            console.log(
                '❌ No se pudo descargar el documento:',
                downloadResponse.status
            )
            continue
        }

        const arrayBuffer =
            await downloadResponse.arrayBuffer()

        const buffer =
            Buffer.from(arrayBuffer)

        // ==================================
        // DETERMINAR EXTENSIÓN
        // ==================================

        let extension = ''

        if (nombreOriginal.includes('.')) {
            extension =
                nombreOriginal
                    .split('.')
                    .pop()
                    .toLowerCase()
        }

        if (!extension) {

            if (mediaMimeType.includes('pdf')) {
                extension = 'pdf'

            } else if (
                mediaMimeType.includes('wordprocessingml')
            ) {
                extension = 'docx'

            } else if (
                mediaMimeType.includes('msword')
            ) {
                extension = 'doc'

            } else if (
                mediaMimeType.includes('spreadsheetml')
            ) {
                extension = 'xlsx'

            } else if (
                mediaMimeType.includes('ms-excel')
            ) {
                extension = 'xls'

            } else if (
                mediaMimeType.includes('presentationml')
            ) {
                extension = 'pptx'

            } else if (
                mediaMimeType.includes('text/plain')
            ) {
                extension = 'txt'

            } else {
                extension = 'bin'
            }
        }

        // ==================================
        // GUARDAR ARCHIVO
        // ==================================

        const nombreFisico =
            `${Date.now()}_${Math.random()
                .toString(36)
                .slice(2, 10)}.${extension}`

        const rutaArchivo =
            path.join(
                WHATSAPP_UPLOADS_DIR,
                nombreFisico
            )

        fs.writeFileSync(
            rutaArchivo,
            buffer
        )

        mediaUrl =
            `/uploads/whatsapp/${nombreFisico}`

        // Guardamos el nombre original
        mediaNombre = nombreOriginal

        console.log(
            '✅ Documento descargado:',
            mediaUrl
        )

    } catch (errorMedia) {

        console.error(
            '❌ Error descargando documento:',
            errorMedia.message
        )

        continue
    }

// ==========================================
// OTROS TIPOS
// ==========================================

} else {

    console.log(
        `⚠️ Tipo de mensaje todavía no soportado: ${mensaje.type}`
    )

    continue
}
                    // ==========================================
                    // CONTACTO DE META
                    // ==========================================

                    const contactoMeta =
                        contactosMeta.find(
                            (contacto) =>
                                contacto.wa_id === telefono
                        )

                    const nombreWhatsApp =
                        contactoMeta?.profile?.name ||
                        'Contacto WhatsApp'

                    // ==========================================
                    // 1. BUSCAR CONTACTO
                    // ==========================================

                    let resultadoContacto =
                        await pool.query(
                            `
                            SELECT *
                            FROM contactos
                            WHERE telefono = $1
                            LIMIT 1
                            `,
                            [telefono]
                        )

                    let contacto

                    // ==========================================
                    // 2. CREAR CONTACTO
                    // ==========================================

                    if (
                        resultadoContacto.rows.length === 0
                    ) {

                        const nuevoContacto =
                            await pool.query(
                                `
                                INSERT INTO contactos
                                (
                                    nombres,
                                    telefono,
                                    estado_prospecto,
                                    origen
                                )
                                VALUES
                                    ($1, $2, 'nuevo', 'whatsapp')
                                RETURNING *
                                `,
                                [
                                    nombreWhatsApp,
                                    telefono
                                ]
                            )

                        contacto =
                            nuevoContacto.rows[0]

                        console.log(
                            '👤 Nuevo contacto creado:',
                            contacto.telefono
                        )

                    } else {

                        contacto =
                            resultadoContacto.rows[0]
                    }

                    // ==========================================
                    // 3. IDENTIFICAR NÚMERO EDUCORE
                    // ==========================================

                    const phoneNumberId =
                        value.metadata?.phone_number_id

                   
if (!phoneNumberId) {
    console.error(
        '❌ Meta no envió phone_number_id. No se puede identificar el número receptor.'
    );

    throw new Error(
        'Webhook recibido sin phone_number_id'
    );
}


                    const resultadoNumero =
                        await pool.query(
                            `
                            SELECT *
                            FROM numeros_whatsapp
                            WHERE meta_phone_number_id = $1
                            LIMIT 1
                            `,
                            [phoneNumberId]
                        )

                   
if (resultadoNumero.rows.length === 0) {
    console.error(
        '❌ Número de WhatsApp no registrado en EDUCORE:',
        phoneNumberId
    );

    throw new Error(
        `Número de WhatsApp no registrado: ${phoneNumberId}`
    );
}


                    const numeroWhatsApp =
                        resultadoNumero.rows[0]

                   
                    // ==========================================
                    // 4. BUSCAR O CREAR CONVERSACIÓN
                    // ==========================================

                    const resultadoConversacion =
                        await pool.query(
                            `
                            INSERT INTO conversaciones (
                                id_contacto,
                                id_numero,
                                estado,
                                ultima_actividad
                            )
                            VALUES (
                                $1,
                                $2,
                                'abierta',
                                CURRENT_TIMESTAMP
                            )
                            ON CONFLICT (id_contacto, id_numero)
                            WHERE estado = 'abierta'
                            DO UPDATE SET
                                ultima_actividad =
                                    conversaciones.ultima_actividad
                            RETURNING *;
                            `,
                            [
                                contacto.id_contacto,
                                numeroWhatsApp.id_numero
                            ]
                        );

                    const conversacion =
                        resultadoConversacion.rows[0];

                    console.log(
                        '💬 Conversación identificada:',
                        conversacion.id_conversacion
                    );

                    // ==========================================
                    // 5. CONVERSACIÓN LISTA
                    // ==========================================


               
                    // ==========================================
                    // 6. EVITAR DUPLICADOS
                    // ==========================================

                    if (mensaje.id) {

                        const duplicado =
                            await pool.query(
                                `
                                SELECT id_mensaje
                                FROM mensajes
                                WHERE meta_message_id = $1
                                LIMIT 1
                                `,
                                [mensaje.id]
                            )

                        if (
                            duplicado.rows.length > 0
                        ) {
                            console.log(
                                '↩️ Mensaje duplicado ignorado'
                            )
                            continue
                        }
                    }

                    
                    // ==========================================
                    // 7. GUARDAR MENSAJE
                    // ==========================================

                    const resultadoMensaje = await pool.query(
                        `
                        INSERT INTO mensajes (
                            id_conversacion,
                            meta_message_id,
                            direccion,
                            tipo,
                            contenido,
                            estado,
                            media_id,
                            media_url,
                            media_mime_type,
                            media_nombre
                        )
                        VALUES (
                            $1,
                            $2,
                            'entrante',
                            $3,
                            $4,
                            'recibido',
                            $5,
                            $6,
                            $7,
                            $8
                        )
                        ON CONFLICT (meta_message_id)
                        WHERE meta_message_id IS NOT NULL
                        DO NOTHING
                        RETURNING id_mensaje;
                        `,
                        [
                            conversacion.id_conversacion,
                            mensaje.id || null,
                            tipoMensaje,
                            contenido,
                            mediaId,
                            mediaUrl,
                            mediaMimeType,
                            mediaNombre
                        ]
                    );

                    if (resultadoMensaje.rows.length === 0) {
                        console.log(
                            '↩️ Mensaje duplicado ignorado'
                        );
                        continue;
                    }

                    console.log(
                        '✅ Mensaje entrante registrado:',
                        resultadoMensaje.rows[0].id_mensaje
                    );

                    // ==========================================
                    // 8. ACTUALIZAR CONVERSACIÓN
                    // ==========================================


                    await pool.query(
                        `
                        UPDATE conversaciones
                        SET
                            ultima_actividad =
                                CURRENT_TIMESTAMP,
                            mensajes_no_leidos =
                                mensajes_no_leidos + 1
                        WHERE id_conversacion = $1
                        `,
                        [
                            conversacion.id_conversacion
                        ]
                    )

                    if (tipoMensaje === 'imagen') {

    console.log(
        '✅ Imagen guardada en EDUCORE:',
        mediaUrl
    )

} else if (tipoMensaje === 'audio') {

    console.log(
        '✅ Audio guardado en EDUCORE:',
        mediaUrl
    )

} else {

    console.log(
        `✅ Mensaje guardado en EDUCORE: ${contenido}`
    )
}
                }
            }
        }

   
        return res.sendStatus(200);

    } catch (error) {
        console.error(
            '❌ Error procesando webhook de WhatsApp:',
            error.message
        );

        if (!res.headersSent) {
            return res.sendStatus(500);
        }
    }
});

// ==========================================
// CONVERTIR AUDIO WEBM A OGG/OPUS
// ==========================================

function convertirAudioAOgg(bufferEntrada) {

    return new Promise((resolve, reject) => {

        const nombreBase =
            `${Date.now()}_${Math.random()
                .toString(36)
                .slice(2, 10)}`;

        const rutaEntrada =
            path.join(
                WHATSAPP_UPLOADS_DIR,
                `${nombreBase}_entrada.webm`
            );

        const rutaSalida =
            path.join(
                WHATSAPP_UPLOADS_DIR,
                `${nombreBase}.ogg`
            );

        // Guardamos temporalmente el WebM
        fs.writeFileSync(
            rutaEntrada,
            bufferEntrada
        );

        execFile(
            'ffmpeg',
            [
                '-y',
                '-i',
                rutaEntrada,

                '-vn',

                '-c:a',
                'libopus',

                '-b:a',
                '32k',

                '-ar',
                '48000',

                '-ac',
                '1',

                rutaSalida
            ],

            (error) => {

                // Eliminar temporal WebM
                try {
                    if (fs.existsSync(rutaEntrada)) {
                        fs.unlinkSync(rutaEntrada);
                    }
                } catch (errorEliminar) {
                    console.log(
                        '⚠️ No se pudo eliminar temporal:',
                        errorEliminar.message
                    );
                }

                if (error) {

                    console.error(
                        '❌ FFmpeg no pudo convertir el audio:',
                        error.message
                    );

                    return reject(error);
                }

                try {

                    const bufferOgg =
                        fs.readFileSync(rutaSalida);

                    resolve({
                        buffer: bufferOgg,
                        ruta: rutaSalida,
                        nombre: `${nombreBase}.ogg`
                    });

                } catch (errorLectura) {

                    reject(errorLectura);
                }
            }
        );
    });
}
app.post(
    '/api/whatsapp/prueba-envio',
    verificarToken,
    verificarAdministrador,
    async (req, res) => {
    try {
        const { numero, mensaje } = req.body;

        const response = await fetch(
            `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
            {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${process.env.WHATSAPP_TOKEN}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    messaging_product: 'whatsapp',
                    recipient_type: 'individual',
                    to: numero,
                    type: 'text',
                    text: {
                        body: mensaje
                    }
                })
            }
        );

        const data = await response.json();

        console.log('📤 Respuesta de Meta:', data);

        if (!response.ok) {
            return res.status(response.status).json(data);
        }

        res.json({
            ok: true,
            meta: data
        });

    } catch (error) {
        console.error('❌ Error enviando WhatsApp:', error);

        res.status(500).json({
            ok: false,
            error: error.message
        });
    }
});
app.listen(PORT, () => {
    console.log(`EDUCORE ejecutándose en http://localhost:${PORT}`);
});