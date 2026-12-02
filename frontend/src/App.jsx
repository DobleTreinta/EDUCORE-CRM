import { useEffect, useRef, useState } from 'react'
import './App.css'
import './educore-minimal.css'
function App() {
  const [usuarioActual, setUsuarioActual] = useState(null)

const [loginCorreo, setLoginCorreo] = useState('')
const [loginPassword, setLoginPassword] = useState('')

const [iniciandoSesion, setIniciandoSesion] = useState(false)
const [errorLogin, setErrorLogin] = useState('')
// ==============================
// RESTAURAR SESIÓN
// ==============================

useEffect(() => {

  const token =
    localStorage.getItem('educore_token')

  const usuarioGuardado =
    localStorage.getItem('educore_usuario')

  if (!token || !usuarioGuardado) {
    return
  }

  try {

    const usuario =
      JSON.parse(usuarioGuardado)

    setUsuarioActual(usuario)

  } catch (error) {

    console.error(
      '❌ Error restaurando sesión:',
      error
    )

    localStorage.removeItem('educore_token')
    localStorage.removeItem('educore_usuario')
  }

}, [])
  const [conversaciones, setConversaciones] = useState([])
  const [conversacionSeleccionada, setConversacionSeleccionada] = useState(null)
  const [mensajes, setMensajes] = useState([])
  const [nuevoMensaje, setNuevoMensaje] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [filtroEstado, setFiltroEstado] = useState('todos')
  const [filtroAsignacion, setFiltroAsignacion] = useState('todas')
  const [enviando, setEnviando] = useState(false)
  const [asesoras, setAsesoras] = useState([])

  // ==============================
// NUEVA CONVERSACIÓN - ADMINISTRACIÓN
// ==============================

const [mostrarAgregarNumero, setMostrarAgregarNumero] = useState(false)
const [telefonoNuevo, setTelefonoNuevo] = useState('')
const [guardandoNumero, setGuardandoNumero] = useState(false)
const [errorNumero, setErrorNumero] = useState('')

  const finalMensajesRef = useRef(null)
  const inputArchivoRef = useRef(null)
  const mediaRecorderRef = useRef(null)
  const audioChunksRef = useRef([])
  const intervaloGrabacionRef = useRef(null)
  const cancelarGrabacionRef = useRef(false)

  const [grabandoAudio, setGrabandoAudio] = useState(false)
  const [segundosGrabacion, setSegundosGrabacion] = useState(0)
  const [audioPendiente, setAudioPendiente] = useState(null)
  const [audioPendienteUrl, setAudioPendienteUrl] = useState(null)
  const [audioPendienteTipo, setAudioPendienteTipo] = useState(null)
  const [mostrarInfoContacto, setMostrarInfoContacto] = useState(false)
  const [editandoContacto, setEditandoContacto] = useState(false)

const [formContacto, setFormContacto] = useState({
  nombres: '',
  apellidos: '',
  correo: '',
  ciudad: '',
  estado_prospecto: '',
  origen: ''
})
// ==============================
// CARGAR ASESORAS
// SOLO ADMINISTRADOR
// ==============================

useEffect(() => {

  if (!usuarioActual) {
    return
  }

  if (usuarioActual.rol !== 'administrador') {
    setAsesoras([])
    return
  }

  const cargarAsesoras = async () => {

    try {

      const token =
        localStorage.getItem('educore_token')

      if (!token) {
        return
      }

      const respuesta = await fetch(
        '/api/usuarios/asesoras',
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      )

      const datos = await respuesta.json()

      if (!respuesta.ok) {
        throw new Error(
          datos.error ||
          'Error obteniendo asesoras'
        )
      }

      setAsesoras(datos.asesoras || [])

    } catch (error) {

      console.error(
        '❌ Error cargando asesoras:',
        error
      )
    }
  }

  cargarAsesoras()

}, [usuarioActual])
 // ==============================
// CARGAR CONVERSACIONES
// ==============================
useEffect(() => {
  const cargarConversaciones = async () => {
    try {
      const token = localStorage.getItem('educore_token')

      const respuesta = await fetch('/api/conversaciones', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      if (!respuesta.ok) {
        throw new Error('No se pudieron cargar las conversaciones')
      }

      const datos = await respuesta.json()

      setConversaciones(datos.conversaciones || [])
    } catch (error) {
      console.error('Error cargando conversaciones:', error)
    }
  }

  // Cargar inmediatamente
  cargarConversaciones()

  // Actualizar bandeja cada 3 segundos
  const intervalo = setInterval(cargarConversaciones, 3000)

  return () => {
    clearInterval(intervalo)
  }
}, [])

  // ==============================
  // SCROLL AUTOMÁTICO
  // ==============================
  useEffect(() => {
    if (finalMensajesRef.current) {
      finalMensajesRef.current.scrollIntoView({
        behavior: 'smooth'
      })
    }
  }, [mensajes])
useEffect(() => {

  if (!conversacionSeleccionada) {
    return
  }

  const conversacionActualizada =
    conversaciones.find(
      conversacion =>
        Number(conversacion.id_conversacion) ===
        Number(conversacionSeleccionada.id_conversacion)
    )

  if (!conversacionActualizada) {
    return
  }

  setConversacionSeleccionada(
    conversacionActual => {

      if (!conversacionActual) {
        return conversacionActual
      }

      return {
        ...conversacionActual,
        ...conversacionActualizada
      }
    }
  )

}, [conversaciones])
  // ==============================
  // ACTUALIZAR MENSAJES AUTOMÁTICAMENTE
  // ==============================
  useEffect(() => {
    if (!conversacionSeleccionada) {
      return
    }

    const actualizarMensajes = async () => {
      try {
        const respuesta = await fetch(
  `/api/conversaciones/${conversacionSeleccionada.id_conversacion}/mensajes`,
  {
    headers: {
      Authorization: `Bearer ${localStorage.getItem('educore_token')}`
    }
  }
)

        if (!respuesta.ok) {
          return
        }

        const datos = await respuesta.json()

        setMensajes(datos.mensajes || [])

       // Marcar como leída SOLO si pertenece a la asesora actual
if (
  conversacionSeleccionada.id_usuario_asesora &&
  String(conversacionSeleccionada.id_usuario_asesora) ===
    String(usuarioActual?.id_usuario)
) {
  const token = localStorage.getItem('educore_token')

  await fetch(
    `/api/conversaciones/${conversacionSeleccionada.id_conversacion}/leida`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  )
}
       setConversaciones((actuales) => {
  const necesitaActualizar = actuales.some(
    (conversacion) =>
      conversacion.id_conversacion ===
        conversacionSeleccionada.id_conversacion &&
      Number(conversacion.mensajes_no_leidos) !== 0
  )

  if (!necesitaActualizar) {
    return actuales
  }

  return actuales.map((conversacion) =>
    conversacion.id_conversacion ===
    conversacionSeleccionada.id_conversacion
      ? {
          ...conversacion,
          mensajes_no_leidos: 0
        }
      : conversacion
  )
})
      } catch (error) {
        console.error('Error actualizando mensajes:', error)
      }
    }

    // Cargar inmediatamente al seleccionar
    actualizarMensajes()

    // Consultar nuevos mensajes y estados cada 3 segundos
    const intervalo = setInterval(actualizarMensajes, 3000)

    return () => {
      clearInterval(intervalo)
    }
  }, [conversacionSeleccionada])

  // ==============================
  // ABRIR CONVERSACIÓN
  // ==============================
  const abrirConversacion = async (conversacion) => {
    setConversacionSeleccionada(conversacion)
    setMensajes([])

    try {
      // Cargar mensajes
      const respuesta = await fetch(
  `/api/conversaciones/${conversacion.id_conversacion}/mensajes`,
  {
    headers: {
      Authorization: `Bearer ${localStorage.getItem('educore_token')}`
    }
  }
)

      if (!respuesta.ok) {
        throw new Error('No se pudieron cargar los mensajes')
      }

      const datos = await respuesta.json()

      setMensajes(datos.mensajes || [])

      // Marcar como leída SOLO si pertenece a la asesora actual
if (
  conversacion.id_usuario_asesora &&
  String(conversacion.id_usuario_asesora) ===
    String(usuarioActual?.id_usuario)
) {
  const respuestaLeida = await fetch(
    `/api/conversaciones/${conversacion.id_conversacion}/leida`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${localStorage.getItem('educore_token')}`
      }
    }
  )

  if (respuestaLeida.ok) {
    setConversaciones((actuales) =>
      actuales.map((item) =>
        item.id_conversacion === conversacion.id_conversacion
          ? {
              ...item,
              mensajes_no_leidos: 0
            }
          : item
      )
    )
  }
}
    } catch (error) {
      console.error('Error abriendo conversación:', error)
      setMensajes([])
    }
  }

  // ==============================
  // ENVIAR MENSAJE
  // ==============================
  const enviarMensaje = async () => {
    if (
      !nuevoMensaje.trim() ||
      !conversacionSeleccionada ||
      enviando
    ) {
      return
    }

    try {
      setEnviando(true)

      const respuesta = await fetch(
        `/api/conversaciones/${conversacionSeleccionada.id_conversacion}/mensajes`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json' ,
            Authorization: `Bearer ${localStorage.getItem('educore_token')}`
          },
          body: JSON.stringify({
            contenido: nuevoMensaje.trim()
          })
        }
      )

      if (!respuesta.ok) {
        throw new Error('No se pudo enviar el mensaje')
      }

      const datos = await respuesta.json()

      setMensajes((mensajesActuales) => [
        ...mensajesActuales,
        datos.mensaje
      ])

      // Actualizar último mensaje en bandeja
      setConversaciones((conversacionesActuales) =>
        conversacionesActuales.map((conversacion) =>
          conversacion.id_conversacion ===
          conversacionSeleccionada.id_conversacion
            ? {
                ...conversacion,
                ultimo_mensaje: nuevoMensaje.trim()
              }
            : conversacion
        )
      )

      setNuevoMensaje('')
    } catch (error) {
      console.error('Error enviando mensaje:', error)
    } finally {
      setEnviando(false)
    }
  }
// ==============================
// SELECCIONAR ARCHIVO
// ==============================
const seleccionarArchivo = async (evento) => {

  const archivo = evento.target.files?.[0]

  if (!archivo) {
    return
  }

  if (!conversacionSeleccionada) {
    alert('Selecciona una conversación primero.')
    evento.target.value = ''
    return
  }

  // ==========================================
  // DETECTAR TIPO DE ARCHIVO
  // ==========================================

  const esImagen =
    archivo.type.startsWith('image/')

  const tiposDocumento = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain'
  ]

  const esDocumento =
    tiposDocumento.includes(archivo.type)

  if (!esImagen && !esDocumento) {

    alert(
      'Este tipo de archivo todavía no está permitido.'
    )

    evento.target.value = ''
    return
  }

  console.log(
    esImagen
      ? '🖼️ Enviando imagen:'
      : '📄 Enviando documento:',
    archivo.name
  )

  try {

    setEnviando(true)

    // ==========================================
    // PREPARAR ARCHIVO
    // ==========================================

    const formData = new FormData()

    if (esImagen) {
      formData.append('imagen', archivo)
    } else {
      formData.append('documento', archivo)
    }

    // ==========================================
    // ELEGIR ENDPOINT
    // ==========================================

    const endpoint =
      esImagen
        ? 'imagen'
        : 'documento'

    // ==========================================
    // ENVIAR AL BACKEND
    // ==========================================

    const respuesta = await fetch(
  `/api/conversaciones/${conversacionSeleccionada.id_conversacion}/${endpoint}`,
  {
    method: 'POST',

    headers: {
      Authorization: `Bearer ${localStorage.getItem('educore_token')}`
    },

    body: formData
  }
)

    const data = await respuesta.json()

    console.log(
      esImagen
        ? '📲 Respuesta imagen:'
        : '📲 Respuesta documento:',
      data
    )

    if (!respuesta.ok) {

      console.error(
        '❌ Error enviando archivo:',
        data
      )

      alert(
        data.error ||
        'No se pudo enviar el archivo.'
      )

      return
    }

    // ==========================================
    // MOSTRARLO EN EDUCORE
    // ==========================================

    if (data.mensaje) {

      setMensajes(
        mensajesActuales => [
          ...mensajesActuales,
          data.mensaje
        ]
      )
    }

    console.log(
      esImagen
        ? '✅ Imagen enviada correctamente'
        : '✅ Documento enviado correctamente'
    )

  } catch (error) {

    console.error(
      '❌ Error enviando archivo:',
      error
    )

    alert(
      'Ocurrió un error enviando el archivo.'
    )

  } finally {

    setEnviando(false)

    evento.target.value = ''
  }
 
}
// ==============================
// GRABAR AUDIO
// ==============================

const iniciarGrabacionAudio = async () => {

  if (!conversacionSeleccionada) {
    alert('Selecciona una conversación primero.')
    return
  }

  try {

    // Pedir permiso al micrófono
    const stream =
      await navigator.mediaDevices.getUserMedia({
        audio: true
      })

    // Elegimos un formato compatible con el navegador
    let opciones = {}

    if (
      MediaRecorder.isTypeSupported(
        'audio/webm;codecs=opus'
      )
    ) {
      opciones = {
        mimeType: 'audio/webm;codecs=opus'
      }
    }

    const recorder =
      new MediaRecorder(
        stream,
        opciones
      )

    mediaRecorderRef.current = recorder
    audioChunksRef.current = []
    cancelarGrabacionRef.current = false

    recorder.ondataavailable = (evento) => {

      if (evento.data.size > 0) {
        audioChunksRef.current.push(
          evento.data
        )
      }
    }

    recorder.onstop = async () => {

      const tipoAudio =
        recorder.mimeType ||
        'audio/webm'

      const audioBlob =
        new Blob(
          audioChunksRef.current,
          {
            type: tipoAudio
          }
        )

      // Apagar el micrófono
      stream
        .getTracks()
        .forEach(track => track.stop())

      audioChunksRef.current = []
      // Si el usuario canceló la grabación,
// no creamos ninguna previsualización.
if (cancelarGrabacionRef.current) {

  cancelarGrabacionRef.current = false

  console.log(
    '🗑️ Grabación cancelada'
  )

  return
}

      console.log(
  '🎙️ Grabación terminada:',
  audioBlob
)

// Guardamos el audio temporalmente.
// Todavía NO se envía a WhatsApp.
setAudioPendiente(audioBlob)
setAudioPendienteTipo(tipoAudio)

const urlTemporal =
  URL.createObjectURL(audioBlob)

setAudioPendienteUrl(urlTemporal)

console.log(
  '🎧 Audio listo para previsualizar'
)
    }

    recorder.start()

setGrabandoAudio(true)
setSegundosGrabacion(0)

intervaloGrabacionRef.current =
  setInterval(() => {

    setSegundosGrabacion(
      segundos => segundos + 1
    )

  }, 1000)

console.log(
  '🔴 Grabando audio...'
)

  } catch (error) {

    console.error(
      '❌ No se pudo iniciar el micrófono:',
      error
    )

    alert(
      'No se pudo acceder al micrófono. Revisa los permisos del navegador.'
    )
  }
}


// ==============================
// DETENER GRABACIÓN
// ==============================

const detenerGrabacionAudio = () => {

  const recorder =
    mediaRecorderRef.current

  if (
    !recorder ||
    recorder.state === 'inactive'
  ) {
    return
  }

  recorder.stop()

  setGrabandoAudio(false)

  if (intervaloGrabacionRef.current) {

    clearInterval(
      intervaloGrabacionRef.current
    )

    intervaloGrabacionRef.current = null
  }

  console.log(
    '⏹️ Grabación detenida'
  )

}
const cancelarGrabacionAudio = () => {

  const recorder =
    mediaRecorderRef.current

  if (
    !recorder ||
    recorder.state === 'inactive'
  ) {
    return
  }

  // Indicamos a onstop que NO debe
  // crear una previsualización.
  cancelarGrabacionRef.current = true

  recorder.stop()

  setGrabandoAudio(false)
  setSegundosGrabacion(0)

  if (intervaloGrabacionRef.current) {

    clearInterval(
      intervaloGrabacionRef.current
    )

    intervaloGrabacionRef.current = null
  }

  console.log(
    '🗑️ Cancelando grabación...'
  )
}
const cancelarAudioPendiente = () => {

  if (audioPendienteUrl) {
    URL.revokeObjectURL(audioPendienteUrl)
  }

  setAudioPendiente(null)
  setAudioPendienteUrl(null)
  setAudioPendienteTipo(null)
  setSegundosGrabacion(0)

  console.log('🗑️ Audio descartado')
}


const enviarAudioPendiente = async () => {

  if (!audioPendiente) {
    return
  }

  const blob = audioPendiente
  const tipo =
    audioPendienteTipo || 'audio/webm'

  // Limpiamos la previsualización
  if (audioPendienteUrl) {
    URL.revokeObjectURL(audioPendienteUrl)
  }

  setAudioPendiente(null)
  setAudioPendienteUrl(null)
  setAudioPendienteTipo(null)
  setSegundosGrabacion(0)

  // Usamos la función que ya teníamos funcionando
  await enviarAudioGrabado(
    blob,
    tipo
  )
}

// ==============================
// ENVIAR AUDIO GRABADO
// ==============================

const enviarAudioGrabado = async (
  audioBlob,
  tipoAudio
) => {

  try {

    setEnviando(true)

    const formData =
      new FormData()

    let extension = 'webm'

    if (tipoAudio.includes('ogg')) {
      extension = 'ogg'
    } else if (
      tipoAudio.includes('mp4')
    ) {
      extension = 'm4a'
    }

    const archivoAudio =
      new File(
        [audioBlob],
        `nota_voz_${Date.now()}.${extension}`,
        {
          type: tipoAudio
        }
      )

    formData.append(
      'audio',
      archivoAudio
    )

    console.log(
      '📤 Enviando nota de voz...'
    )

    const respuesta =
  await fetch(
    `/api/conversaciones/${conversacionSeleccionada.id_conversacion}/audio`,
    {
      method: 'POST',

      headers: {
        Authorization: `Bearer ${localStorage.getItem('educore_token')}`
      },

      body: formData
    }
  )
    const data =
      await respuesta.json()

    console.log(
      '🎙️ Respuesta audio:',
      data
    )

    if (!respuesta.ok) {

      console.error(
        '❌ Error enviando audio:',
        data
      )

      alert(
        data.error ||
        'No se pudo enviar el audio.'
      )

      return
    }

    if (data.mensaje) {

      setMensajes(
        mensajesActuales => [
          ...mensajesActuales,
          data.mensaje
        ]
      )
    }

    console.log(
      '✅ Audio enviado correctamente'
    )

  } catch (error) {

    console.error(
      '❌ Error enviando audio:',
      error
    )

    alert(
      'Ocurrió un error enviando el audio.'
    )

  } finally {

    setEnviando(false)
  }
}
  // ==============================
  // ENTER PARA ENVIAR
  // ==============================
  const manejarTecla = (evento) => {
    if (evento.key === 'Enter' && !evento.shiftKey) {
      evento.preventDefault()
      enviarMensaje()
    }
  }
  // ==============================
// EDITAR CONTACTO
// ==============================
const iniciarEdicionContacto = () => {

  if (!conversacionSeleccionada) {
    return
  }

  setFormContacto({
    nombres:
      conversacionSeleccionada.nombres || '',

    apellidos:
      conversacionSeleccionada.apellidos || '',

    correo:
      conversacionSeleccionada.correo || '',

    ciudad:
      conversacionSeleccionada.ciudad || '',

    estado_prospecto:
      conversacionSeleccionada.estado_prospecto || '',

    origen:
      conversacionSeleccionada.origen || ''
  })

  setEditandoContacto(true)
}
// ==============================
// GUARDAR CONTACTO
// ==============================

const guardarContacto = async () => {

  if (!conversacionSeleccionada) {
    return
  }

  try {

    const respuesta = await fetch(
      `/api/contactos/${conversacionSeleccionada.id_contacto}`,
      {
        method: 'PUT',

        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('educore_token')}`
        },

        body: JSON.stringify({
          nombres: formContacto.nombres.trim(),
          apellidos: formContacto.apellidos.trim(),
          correo: formContacto.correo.trim(),
          ciudad: formContacto.ciudad.trim(),
          estado_prospecto:
            formContacto.estado_prospecto,
          origen: formContacto.origen
        })
      }
    )

    const datos = await respuesta.json()

    if (!respuesta.ok) {

      console.error(
        '❌ Error actualizando contacto:',
        datos
      )

      alert(
        datos.error ||
        'No se pudo actualizar el contacto.'
      )

      return
    }

    const contactoActualizado = datos.contacto

    // Actualizar la conversación seleccionada
    // inmediatamente en pantalla.
    setConversacionSeleccionada(
      conversacionActual => ({
        ...conversacionActual,
        nombres: contactoActualizado.nombres,
        apellidos: contactoActualizado.apellidos,
        correo: contactoActualizado.correo,
        ciudad: contactoActualizado.ciudad,
        estado_prospecto:
          contactoActualizado.estado_prospecto,
        origen: contactoActualizado.origen
      })
    )

    // Actualizar también el contacto
    // en la lista izquierda.
    setConversaciones(
      conversacionesActuales =>
        conversacionesActuales.map(
          conversacion =>
            conversacion.id_contacto ===
            contactoActualizado.id_contacto
              ? {
                  ...conversacion,
                  nombres:
                    contactoActualizado.nombres,
                  apellidos:
                    contactoActualizado.apellidos,
                  correo:
                    contactoActualizado.correo,
                  ciudad:
                    contactoActualizado.ciudad,
                  estado_prospecto:
                    contactoActualizado.estado_prospecto,
                  origen:
                    contactoActualizado.origen
                }
              : conversacion
        )
    )

    setEditandoContacto(false)

    console.log(
      '✅ Contacto actualizado:',
      contactoActualizado
    )

  } catch (error) {

    console.error(
      '❌ Error guardando contacto:',
      error
    )

    alert(
      'Ocurrió un error guardando el contacto.'
    )
  }
}
// ==============================
// ASIGNAR ASESORA
// ==============================

const asignarAsesora = async (idUsuario) => {

  if (!conversacionSeleccionada) {
    return
  }

  try {

    const idAsesora =
      idUsuario === ''
        ? null
        : Number(idUsuario)

    const respuesta = await fetch(
  `/api/conversaciones/${conversacionSeleccionada.id_conversacion}/asignar`,
  {
    method: 'PUT',

    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${localStorage.getItem('educore_token')}`
    },

    body: JSON.stringify({
      id_usuario_asesora: idAsesora
    })
  }
)

    const datos = await respuesta.json()

    if (!respuesta.ok) {

      alert(
        datos.error ||
        'No se pudo asignar la asesora.'
      )

      return
    }

    const asesoraSeleccionada =
      asesoras.find(
        asesora =>
          Number(asesora.id_usuario) ===
          Number(idAsesora)
      )

    const nuevosDatos = {
      id_usuario_asesora: idAsesora,

      asesora_nombres:
        asesoraSeleccionada?.nombres || null,

      asesora_apellidos:
        asesoraSeleccionada?.apellidos || null
    }

    // Actualizar chat abierto
    setConversacionSeleccionada(
      conversacion => ({
        ...conversacion,
        ...nuevosDatos
      })
    )

    // Actualizar bandeja
    setConversaciones(
      conversacionesActuales =>
        conversacionesActuales.map(
          conversacion =>
            conversacion.id_conversacion ===
            conversacionSeleccionada.id_conversacion
              ? {
                  ...conversacion,
                  ...nuevosDatos
                }
              : conversacion
        )
    )

    console.log(
      '✅ Asesora asignada correctamente'
    )

  } catch (error) {

    console.error(
      '❌ Error asignando asesora:',
      error
    )

    alert(
      'Ocurrió un error asignando la asesora.'
    )
  }
}
// ==========================================
// TOMAR CONVERSACIÓN
// ==========================================

const tomarConversacion = async () => {

  if (!conversacionSeleccionada) {
    return
  }

  try {

    const token =
      localStorage.getItem('educore_token')

    const respuesta = await fetch(
      `/api/conversaciones/${conversacionSeleccionada.id_conversacion}/tomar`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    )

    const datos = await respuesta.json()

    if (!respuesta.ok) {
      throw new Error(
        datos.error ||
        'No se pudo tomar la conversación'
      )
    }

    const nuevosDatos = {
      id_usuario_asesora:
        datos.conversacion.id_usuario_asesora,

      asesora_nombres:
        usuarioActual?.nombres || null,

      asesora_apellidos:
        usuarioActual?.apellidos || null
    }

    // Actualizar conversación abierta
    setConversacionSeleccionada(
      conversacion => ({
        ...conversacion,
        ...nuevosDatos
      })
    )

    // Actualizar lista lateral
    setConversaciones(
      conversacionesActuales =>
        conversacionesActuales.map(
          conversacion =>
            String(conversacion.id_conversacion) ===
            String(
              conversacionSeleccionada.id_conversacion
            )
              ? {
                  ...conversacion,
                  ...nuevosDatos
                }
              : conversacion
        )
    )

    console.log(
      '✅ Conversación tomada correctamente'
    )

  } catch (error) {

    console.error(
      '❌ Error tomando conversación:',
      error
    )

    alert(error.message)
  }
}
// ==========================================
// FINALIZAR CONVERSACIÓN
// ==========================================

const finalizarConversacion = async () => {

  if (!conversacionSeleccionada) {
    return
  }

  const confirmar = window.confirm(
    '¿Deseas finalizar esta conversación?'
  )

  if (!confirmar) {
    return
  }

  try {

    const token =
      localStorage.getItem('educore_token')

    const idConversacion =
      conversacionSeleccionada.id_conversacion

    const respuesta = await fetch(
      `/api/conversaciones/${idConversacion}/cerrar`,
      {
        method: 'PATCH',

        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    )

    const datos = await respuesta.json()

    if (!respuesta.ok) {
      throw new Error(
        datos.error ||
        'No se pudo finalizar la conversación'
      )
    }

    // Quitar inmediatamente de la bandeja
    setConversaciones(
      conversacionesActuales =>
        conversacionesActuales.filter(
          conversacion =>
            String(conversacion.id_conversacion) !==
            String(idConversacion)
        )
    )

    // Cerrar el chat abierto
    setConversacionSeleccionada(null)
    setMensajes([])

    console.log(
      '✅ Conversación finalizada correctamente'
    )

  } catch (error) {

    console.error(
      '❌ Error finalizando conversación:',
      error
    )

    alert(error.message)
  }
}
  // ==============================
  // FILTRAR CONVERSACIONES
  // ==============================
  const conversacionesFiltradas = conversaciones.filter(
  (conversacion) => {

    const nombreCompleto =
      `${conversacion.nombres || ''} ${
        conversacion.apellidos || ''
      }`.toLowerCase()

    const telefono = String(
      conversacion.telefono || ''
    ).toLowerCase()

    const textoBusqueda =
      busqueda.toLowerCase().trim()

    // ¿Coincide con la búsqueda?
    const coincideBusqueda =
      nombreCompleto.includes(textoBusqueda) ||
      telefono.includes(textoBusqueda)

    // ¿Coincide con el estado seleccionado?
    const coincideEstado =
      filtroEstado === 'todos' ||
      conversacion.estado_prospecto === filtroEstado
   const coincideAsignacion =
      filtroAsignacion === 'todas' ||
      (
        filtroAsignacion === 'asignadas' &&
        String(conversacion.id_usuario_asesora) ===
          String(usuarioActual?.id_usuario)
      ) ||
      (
        filtroAsignacion === 'sin_asignar' &&
        !conversacion.id_usuario_asesora
      )
          return (
      coincideBusqueda &&
      coincideEstado &&
      coincideAsignacion
    )
    
  }
)
      // ==========================================
// INICIAR SESIÓN
// ==========================================

const iniciarSesion = async (evento) => {

  evento.preventDefault()

  if (!loginCorreo.trim() || !loginPassword) {
    setErrorLogin(
      'Ingresa tu correo y contraseña.'
    )
    return
  }

  try {

    setIniciandoSesion(true)
    setErrorLogin('')

    const respuesta = await fetch(
      '/api/auth/login',
      {
        method: 'POST',

        headers: {
          'Content-Type': 'application/json'
        },

        body: JSON.stringify({
          correo: loginCorreo.trim(),
          password: loginPassword
        })
      }
    )

    const datos = await respuesta.json()

    if (!respuesta.ok) {
      setErrorLogin(
        datos.error ||
        'No se pudo iniciar sesión.'
      )
      return
    }

    // Guardamos temporalmente la sesión
    localStorage.setItem(
      'educore_token',
      datos.token
    )

    localStorage.setItem(
      'educore_usuario',
      JSON.stringify(datos.usuario)
    )

    setUsuarioActual(datos.usuario)

    setLoginPassword('')

  } catch (error) {

    console.error(
      '❌ Error iniciando sesión:',
      error
    )

    setErrorLogin(
      'No se pudo conectar con EDUCORE.'
    )

  } finally {

    setIniciandoSesion(false)
  }
}
// ==========================================
// CERRAR SESIÓN
// ==========================================

const cerrarSesion = () => {

  localStorage.removeItem('educore_token')
  localStorage.removeItem('educore_usuario')

  setUsuarioActual(null)

  setLoginCorreo('')
  setLoginPassword('')
  setErrorLogin('')

}
if (!usuarioActual) {

  return (

    <div className="login-page">

      <div className="login-card">

        <div className="login-brand">
          <h1>EDUCORE</h1>

          <span>
            Centro de conversaciones
          </span>
        </div>

        <div className="login-titulo">
          <h2>Bienvenido</h2>

          <p>
            Ingresa a tu espacio de trabajo.
          </p>
        </div>

        <form
          className="login-form"
          onSubmit={iniciarSesion}
        >

          <label>
            Correo electrónico

            <input
              type="email"
              value={loginCorreo}
              onChange={(evento) =>
                setLoginCorreo(evento.target.value)
              }
              placeholder="nombre@empresa.com"
              autoComplete="email"
            />
          </label>

          <label>
            Contraseña

            <input
              type="password"
              value={loginPassword}
              onChange={(evento) =>
                setLoginPassword(evento.target.value)
              }
              placeholder="••••••••"
              autoComplete="current-password"
            />
          </label>

          {errorLogin && (
            <div className="login-error">
              {errorLogin}
            </div>
          )}

          <button
            type="submit"
            disabled={iniciandoSesion}
          >
            {iniciandoSesion
              ? 'Ingresando...'
              : 'Iniciar sesión'}
          </button>

        </form>

        <div className="login-footer">
          EDUCORE · Gestión de conversaciones
        </div>

      </div>

    </div>
  )
}


  // ==============================
  // OBTENER INICIAL
  // ==============================
  const obtenerInicial = (nombre) => {
    if (!nombre) return '?'

    return nombre.charAt(0).toUpperCase()
  }

  // ==============================
  // ESTADO DEL MENSAJE WHATSAPP
  // ==============================
  const obtenerEstadoMensaje = (estado) => {
    switch (estado) {
      case 'enviado':
        return '✓'

      case 'entregado':
        return '✓✓'

      case 'leido':
        return '✓✓'

      case 'fallido':
        return '⚠'

      default:
        return '✓'
    }
  }

  // ==============================
  // FORMATEAR HORA
  // ==============================
  const obtenerHora = (fecha) => {
    if (!fecha) return ''

    const fechaMensaje = new Date(fecha)

    if (Number.isNaN(fechaMensaje.getTime())) {
      return ''
    }

    return fechaMensaje.toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  return (
    <div className="app">

      {/* ========================= */}
      {/* PANEL IZQUIERDO */}
      {/* ========================= */}

      <aside className="sidebar">

        <div className="sidebar-header">
          <div>
            <h1>EDUCORE</h1>
            <span>Centro de conversaciones</span>
          </div>

          <div className="estado-online">
            <span className="punto-online"></span>
            Online
          </div>
        </div>
<div className="usuario-sesion">

  <div className="usuario-sesion-avatar">
    {usuarioActual?.nombres?.charAt(0)?.toUpperCase()}
  </div>

  <div className="usuario-sesion-info">

    <strong>
      {usuarioActual?.nombres}
    </strong>

    <span>
      {usuarioActual?.rol}
    </span>

  </div>

  <button
    type="button"
    className="boton-cerrar-sesion"
    onClick={cerrarSesion}
    title="Cerrar sesión"
  >
    Salir
  </button>

</div>
        <div className="filtros-estados">

  <button
    type="button"
    className={
      filtroEstado === 'todos'
        ? 'filtro-estado activo'
        : 'filtro-estado'
    }
    onClick={() => setFiltroEstado('todos')}
  >
    Todos
  </button>

  <button
    type="button"
    className={
      filtroEstado === 'nuevo'
        ? 'filtro-estado activo'
        : 'filtro-estado'
    }
    onClick={() => setFiltroEstado('nuevo')}
  >
    Nuevos
  </button>

  <button
    type="button"
    className={
      filtroEstado === 'interesado'
        ? 'filtro-estado activo'
        : 'filtro-estado'
    }
    onClick={() => setFiltroEstado('interesado')}
  >
    Interesados
  </button>

  <button
    type="button"
    className={
      filtroEstado === 'seguimiento'
        ? 'filtro-estado activo'
        : 'filtro-estado'
    }
    onClick={() => setFiltroEstado('seguimiento')}
  >
    Seguimiento
  </button>

  <button
    type="button"
    className={
      filtroEstado === 'matriculado'
        ? 'filtro-estado activo'
        : 'filtro-estado'
    }
    onClick={() => setFiltroEstado('matriculado')}
  >
    Matriculados
  </button>

</div>
<div className="filtros-asignacion">

  <button
    type="button"
    className={
      filtroAsignacion === 'todas'
        ? 'filtro-asignacion activo'
        : 'filtro-asignacion'
    }
    onClick={() => setFiltroAsignacion('todas')}
  >
    Disponibles
  </button>

  <button
    type="button"
    className={
      filtroAsignacion === 'asignadas'
        ? 'filtro-asignacion activo'
        : 'filtro-asignacion'
    }
    onClick={() => setFiltroAsignacion('asignadas')}
  >
    Mis conversaciones
  </button>

  <button
    type="button"
    className={
      filtroAsignacion === 'sin_asignar'
        ? 'filtro-asignacion activo'
        : 'filtro-asignacion'
    }
    onClick={() => setFiltroAsignacion('sin_asignar')}
  >
    Sin asignar
  </button>

</div>

        <div className="titulo-conversaciones">

  <span>CONVERSACIONES</span>

  <div style={{
    display: 'flex',
    alignItems: 'center',
    gap: '8px'
  }}>

    {usuarioActual?.rol === 'administracion' && (
      <button
        type="button"
        onClick={() => {
          setTelefonoNuevo('')
          setErrorNumero('')
          setMostrarAgregarNumero(true)
        }}
        style={{
          background: '#2563eb',
          color: 'white',
          border: 'none',
          borderRadius: '6px',
          padding: '7px 10px',
          cursor: 'pointer',
          fontSize: '12px'
        }}
      >
        + Agregar número
      </button>
    )}

    <span className="contador">
      {conversacionesFiltradas.length}
    </span>

  </div>

</div>

{mostrarAgregarNumero && usuarioActual?.rol === 'administracion' && (

  <form
    onSubmit={async (evento) => {
      evento.preventDefault()

      if (guardandoNumero) return

      const numero = telefonoNuevo.replace(/\D/g, '')
      const telefono = numero.startsWith('51')
        ? numero
        : `51${numero}`

      if (!/^51[9]\d{8}$/.test(telefono)) {
        setErrorNumero('Ingresa un celular peruano válido de 9 dígitos.')
        return
      }

      try {
        setGuardandoNumero(true)
        setErrorNumero('')

        const respuesta = await fetch('/api/conversaciones/nueva', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localStorage.getItem('educore_token')}`
          },
          body: JSON.stringify({ telefono })
        })

        const datos = await respuesta.json()

        if (!respuesta.ok) {
          throw new Error(datos.error || 'No se pudo crear la conversación.')
        }

        const respuestaLista = await fetch('/api/conversaciones', {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('educore_token')}`
          }
        })

        if (!respuestaLista.ok) {
          throw new Error('Conversación creada, pero no se pudo actualizar la lista.')
        }

        const datosLista = await respuestaLista.json()
        const lista = datosLista.conversaciones || []

        
setConversaciones(lista)

setFiltroEstado('todos')
setFiltroAsignacion('todas')
setBusqueda('')

const nuevaConversacion = lista.find(
  (conversacion) =>
    String(conversacion.telefono).replace(/\D/g, '') === telefono
)

if (nuevaConversacion) {
  await abrirConversacion(nuevaConversacion)
} else {
  console.warn(
    'La conversación fue creada, pero aún no aparece en la bandeja.'
  )
}

setMostrarAgregarNumero(false)
setTelefonoNuevo('')


      } catch (error) {
        setErrorNumero(error.message)
      } finally {
        setGuardandoNumero(false)
      }
    }}
    style={{
      padding: '14px',
      margin: '10px',
      border: '1px solid #ddd',
      borderRadius: '10px',
      display: 'flex',
      flexDirection: 'column',
      gap: '10px'
    }}
  >

    <strong>Nueva conversación</strong>

    <label htmlFor="telefono-nuevo">
      Número de WhatsApp
    </label>

    <input
      id="telefono-nuevo"
      type="tel"
      inputMode="numeric"
      placeholder="987654321"
      value={telefonoNuevo}
      onChange={(evento) => setTelefonoNuevo(evento.target.value)}
      maxLength={12}
      required
      style={{
        padding: '10px',
        border: '1px solid #ccc',
        borderRadius: '6px'
      }}
    />

    {errorNumero && (
      <p style={{ color: '#dc2626', fontSize: '12px', margin: 0 }}>
        {errorNumero}
      </p>
    )}

    <button
      type="submit"
      disabled={guardandoNumero}
      style={{
        padding: '10px',
        background: '#2563eb',
        color: 'white',
        border: 'none',
        borderRadius: '6px',
        cursor: 'pointer'
      }}
    >
      {guardandoNumero ? 'Guardando...' : 'Crear conversación'}
    </button>

    <button
      type="button"
      onClick={() => {
        setMostrarAgregarNumero(false)
        setTelefonoNuevo('')
        setErrorNumero('')
      }}
    >
      Cancelar
    </button>

  </form>

)}

        <div className="lista-conversaciones">

          {conversacionesFiltradas.length === 0 ? (
            <div className="sin-conversaciones">
              No hay conversaciones
            </div>
          ) : (
            conversacionesFiltradas.map((conversacion) => {

              const seleccionada =
                conversacionSeleccionada?.id_conversacion ===
                conversacion.id_conversacion

              return (
                <div
                  key={conversacion.id_conversacion}
                  className={`item-conversacion ${
                    seleccionada ? 'seleccionada' : ''
                  }`}
                  onClick={() =>
                    abrirConversacion(conversacion)
                  }
                >

                  <div className="avatar">
                    {obtenerInicial(conversacion.nombres)}
                  </div>

                  <div className="info-conversacion">

                    <div className="nombre-con-contador">

                      <strong>
                        {conversacion.nombres}{' '}
                        {conversacion.apellidos}
                      </strong>

                      {Number(conversacion.mensajes_no_leidos) > 0 && (
                        <span className="contador-no-leidos">
                          {conversacion.mensajes_no_leidos}
                        </span>
                      )}

                    </div>
                      {conversacion.estado_prospecto && (

  <span
    className={`estado-prospecto estado-${conversacion.estado_prospecto}`}
  >
    {conversacion.estado_prospecto
      .replace('_', ' ')
      .toUpperCase()}
  </span>

)}
<div
  className={`asesora-conversacion ${
    conversacion.id_usuario_asesora
      ? 'asesora-asignada'
      : 'asesora-sin-asignar'
  }`}
>
  <span className="asesora-icono">
    👤
  </span>

  <span>
    {conversacion.id_usuario_asesora
      ? `${conversacion.asesora_nombres || ''} ${
          conversacion.asesora_apellidos || ''
        }`.trim()
      : 'Sin asignar'}
  </span>
</div>
                    <p>
                      {conversacion.ultimo_mensaje || 'Sin mensajes'}
                    </p>

                  </div>

                </div>
              )
            })
          )}

        </div>

      </aside>

      {/* ========================= */}
      {/* PANEL DEL CHAT */}
      {/* ========================= */}

      <main className="chat">

        {!conversacionSeleccionada ? (

          <div className="chat-vacio">

            <div className="chat-vacio-contenido">
              <h2>EDUCORE</h2>

              <p>
                Selecciona una conversación para comenzar
              </p>
            </div>

          </div>

        ) : (

          <>

            {/* CABECERA */}

            <header className="chat-header">

              <div className="chat-contacto">

                <div className="avatar">
                  {obtenerInicial(
                    conversacionSeleccionada.nombres
                  )}
                </div>

                <div>

                  <strong>
                    {conversacionSeleccionada.nombres}{' '}
                    {conversacionSeleccionada.apellidos}
                  </strong>

                  <span>
                    +{conversacionSeleccionada.telefono}
                  </span>

                </div>

              </div>

             <div className="acciones-chat-header">

  {String(conversacionSeleccionada.id_usuario_asesora) ===
  String(usuarioActual?.id_usuario) && (
    <button
      type="button"
      className="boton-finalizar-conversacion"
      onClick={finalizarConversacion}
    >
      Finalizar conversación
    </button>
)}

  <button
    className="menu-chat"
    type="button"
    title="Información del contacto"
    onClick={() => {
      setEditandoContacto(false)
      setMostrarInfoContacto(true)
    }}
  >
    ⓘ
  </button>

</div>

            </header>

            {/* ========================= */}
            {/* MENSAJES */}
            {/* ========================= */}

            <section className="mensajes">

              <div className="separador-fecha">
                HOY
              </div>

              {mensajes.length === 0 ? (

                <div className="sin-mensajes">
                  No hay mensajes en esta conversación.
                </div>

              ) : (

                mensajes.map((mensaje, index) => {
                  console.log('📨 MENSAJE FRONTEND:', mensaje)
                  const saliente =
                    mensaje.direccion === 'saliente'

                  return (

                    <div
                      key={
                        mensaje.id_mensaje ||
                        `${mensaje.direccion}-${index}`
                      }
                      className={`fila-mensaje ${
                        saliente
                          ? 'mensaje-derecha'
                          : 'mensaje-izquierda'
                      }`}
                    >

                      <div
                        className={`burbuja ${
                          saliente
                            ? 'burbuja-saliente'
                            : 'burbuja-entrante'
                        }`}
                      >

                        <div className="contenido-mensaje">

  {/* IMAGEN */}
  {mensaje.tipo === 'imagen' ? (

    <>
      <img
        src={`http://localhost:3000${mensaje.media_url}`}
        alt="Imagen de WhatsApp"
        className="imagen-whatsapp"
        onClick={() =>
          window.open(
            `http://localhost:3000${mensaje.media_url}`,
            '_blank'
          )
        }
      />

      {mensaje.contenido && (
        <div className="caption-imagen">
          {mensaje.contenido}
        </div>
      )}
    </>

  ) : mensaje.tipo === 'audio' ? (

    /* AUDIO */
    <div className="audio-whatsapp">
      <audio
        controls
        preload="metadata"
        src={`http://localhost:3000${mensaje.media_url}`}
      >
        Tu navegador no soporta audio.
      </audio>
    </div>

  ) : mensaje.tipo === 'documento' ? (

    /* DOCUMENTO */
    <div
      className="documento-whatsapp"
      onClick={() =>
        window.open(
          `http://localhost:3000${mensaje.media_url}`,
          '_blank'
        )
      }
    >
      <div className="documento-icono">
        📄
      </div>

      <div className="documento-info">

        <div className="documento-nombre">
          {mensaje.media_nombre || 'Documento'}
        </div>

        <div className="documento-tipo">
          {mensaje.media_mime_type === 'application/pdf'
            ? 'Documento PDF'
            : 'Documento'}
        </div>

        <div className="documento-abrir">
          Abrir documento
        </div>

      </div>
    </div>

  ) : (

    /* TEXTO */
    mensaje.contenido

  )}

</div>

                        <div className="meta-mensaje">

                          <span>
                            {obtenerHora(
                              mensaje.fecha_envio
                            )}
                          </span>

                          {saliente && (

                            <span
                              className={`check ${
                                mensaje.estado === 'leido'
                                  ? 'check-leido'
                                  : ''
                              }`}
                              title={mensaje.estado || 'enviado'}
                            >
                              {obtenerEstadoMensaje(
                                mensaje.estado
                              )}
                            </span>

                          )}

                        </div>

                      </div>

                    </div>

                  )
                })

              )}

              <div ref={finalMensajesRef} />

            </section>

            {/* ========================= */}
            {/* CAJA PARA ESCRIBIR */}
            {/* ========================= */}

            <footer className="composer">

  {audioPendiente && audioPendienteUrl ? (

    /* =====================================
       PREVISUALIZACIÓN DE AUDIO
       ===================================== */

    <div className="audio-pendiente">

      <button
        type="button"
        className="boton-descartar-audio"
        onClick={cancelarAudioPendiente}
        title="Eliminar grabación"
      >
        🗑️
      </button>

      <audio
        controls
        preload="metadata"
        src={audioPendienteUrl}
        className="preview-audio"
      />

      <button
        type="button"
        className="boton-enviar-audio"
        onClick={enviarAudioPendiente}
        title="Enviar audio"
      >
        ➤
      </button>

    </div>

  ) : grabandoAudio ? (

    /* =====================================
       GRABANDO
       ===================================== */

    <>

      <div className="estado-grabacion">

        <span className="punto-grabacion">
          ●
        </span>

        <span>
          Grabando
        </span>

        <strong>
          {String(
            Math.floor(segundosGrabacion / 60)
          ).padStart(2, '0')}
          :
          {String(
            segundosGrabacion % 60
          ).padStart(2, '0')}
        </strong>

      </div>
          <button
  type="button"
  className="boton-cancelar-grabacion"
  title="Cancelar grabación"
  onClick={cancelarGrabacionAudio}
>
  🗑️
</button>
      <button
        type="button"
        className="boton-microfono grabando"
        title="Detener grabación"
        onClick={detenerGrabacionAudio}
      >
        ⏹️
      </button>

    </>

  ) : (

    /* =====================================
       COMPOSITOR NORMAL
       ===================================== */
      String(conversacionSeleccionada.id_usuario_asesora) ===
String(usuarioActual?.id_usuario) ? (

  
    <>

      <button
        className="boton-adjuntar"
        type="button"
        title="Adjuntar"
        onClick={() =>
          inputArchivoRef.current?.click()
        }
      >
        +
      </button>

      <input
        ref={inputArchivoRef}
        type="file"
        accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
        style={{ display: 'none' }}
        onChange={seleccionarArchivo}
      />

      <textarea
        value={nuevoMensaje}
        onChange={(evento) =>
          setNuevoMensaje(evento.target.value)
        }
        onKeyDown={manejarTecla}
        placeholder="Escribe un mensaje..."
        rows="1"
      />

      <button
        type="button"
        className="boton-microfono"
        title="Grabar nota de voz"
        onClick={iniciarGrabacionAudio}
        disabled={enviando}
      >
        🎙️
      </button>

      <button
        className="boton-enviar"
        type="button"
        onClick={enviarMensaje}
        disabled={
          enviando || !nuevoMensaje.trim()
        }
        title="Enviar mensaje"
      >
        {enviando ? '...' : '➤'}
      </button>

    </>

) : (

  <div className="chat-bloqueado">
  <span>🔒 Toma esta conversación para poder responder</span>

  <button
    type="button"
    onClick={tomarConversacion}
    className="boton-tomar-conversacion"
  >
    Tomar conversación
  </button>
</div>  

)


  )}

</footer>

          </>

        )}
{mostrarInfoContacto && conversacionSeleccionada && (

  <aside className="panel-contacto">

    <div className="panel-contacto-header">

      <strong>
        Información del contacto
      </strong>

      <button
        type="button"
        className="cerrar-panel-contacto"
        onClick={() =>
          setMostrarInfoContacto(false)
        }
        title="Cerrar"
      >
        ✕
      </button>

    </div>

    <div className="panel-contacto-perfil">

      <div className="avatar-contacto-grande">
        {obtenerInicial(
          conversacionSeleccionada.nombres
        )}
      </div>

      <h3>
        {conversacionSeleccionada.nombres}{' '}
        {conversacionSeleccionada.apellidos}
      </h3>

      <span>
        +{conversacionSeleccionada.telefono}
      </span>

    </div>

    {editandoContacto ? (

  /* =====================================
     FORMULARIO EDITAR CONTACTO
     ===================================== */

  <div className="panel-contacto-formulario">

    <label>
      Nombres

      <input
        type="text"
        value={formContacto.nombres}
        onChange={(evento) =>
          setFormContacto({
            ...formContacto,
            nombres: evento.target.value
          })
        }
      />
    </label>

    <label>
      Apellidos

      <input
        type="text"
        value={formContacto.apellidos}
        onChange={(evento) =>
          setFormContacto({
            ...formContacto,
            apellidos: evento.target.value
          })
        }
      />
    </label>

    <label>
      Correo

      <input
        type="email"
        value={formContacto.correo}
        onChange={(evento) =>
          setFormContacto({
            ...formContacto,
            correo: evento.target.value
          })
        }
        placeholder="Sin registrar"
      />
    </label>

    <label>
      Ciudad

      <input
        type="text"
        value={formContacto.ciudad}
        onChange={(evento) =>
          setFormContacto({
            ...formContacto,
            ciudad: evento.target.value
          })
        }
        placeholder="Sin registrar"
      />
    </label>

    <label>
      Estado del prospecto

      <select
        value={formContacto.estado_prospecto}
        onChange={(evento) =>
          setFormContacto({
            ...formContacto,
            estado_prospecto: evento.target.value
          })
        }
      >
        <option value="">
          Sin registrar
        </option>

        <option value="nuevo">
          Nuevo
        </option>

        <option value="contactado">
          Contactado
        </option>

        <option value="interesado">
          Interesado
        </option>

        <option value="seguimiento">
          Seguimiento
        </option>

        <option value="matriculado">
          Matriculado
        </option>

        <option value="no_interesado">
          No interesado
        </option>
      </select>

    </label>

    <label>
      Origen

      <select
        value={formContacto.origen}
        onChange={(evento) =>
          setFormContacto({
            ...formContacto,
            origen: evento.target.value
          })
        }
      >
        <option value="">
          Sin registrar
        </option>

        <option value="WhatsApp">
          WhatsApp
        </option>

        <option value="Facebook">
          Facebook
        </option>

        <option value="Instagram">
          Instagram
        </option>

        <option value="TikTok">
          TikTok
        </option>

        <option value="Web">
          Página web
        </option>

        <option value="Referido">
          Referido
        </option>

        <option value="Otro">
          Otro
        </option>
      </select>

    </label>

  </div>

) : (

  /* =====================================
     INFORMACIÓN DEL CONTACTO
     ===================================== */

  <div className="panel-contacto-datos">
<div className="dato-contacto">

  <span>
    Asesora asignada
  </span>

  {usuarioActual?.rol === 'administrador' ? (
  <select
    value={conversacionSeleccionada?.id_usuario_asesora || ''}
    onChange={(e) => asignarAsesora(e.target.value)}
  >
    <option value="">
      Sin asignar
    </option>

    {asesoras.map((asesora) => (
      <option
        key={asesora.id_usuario}
        value={asesora.id_usuario}
      >
        {asesora.nombres} {asesora.apellidos}
      </option>
    ))}
  </select>
) : (
  <div className="contact-info-value">
    {conversacionSeleccionada?.id_usuario_asesora
      ? `${conversacionSeleccionada?.asesora_nombres || ''} ${conversacionSeleccionada?.asesora_apellidos || ''}`.trim()
      : 'Sin asignar'}
  </div>
)}


</div>
    <div className="dato-contacto">
      <span>Correo</span>
      <strong>
        {conversacionSeleccionada.correo ||
          'Sin registrar'}
      </strong>
    </div>

    <div className="dato-contacto">
      <span>Ciudad</span>
      <strong>
        {conversacionSeleccionada.ciudad ||
          'Sin registrar'}
      </strong>
    </div>

    <div className="dato-contacto">
      <span>Estado del prospecto</span>
      <strong>
        {conversacionSeleccionada.estado_prospecto ||
          'Sin registrar'}
      </strong>
    </div>

    <div className="dato-contacto">
      <span>Origen</span>
      <strong>
        {conversacionSeleccionada.origen ||
          'Sin registrar'}
      </strong>
    </div>

  </div>

)}

    <div className="panel-contacto-footer">

  {editandoContacto ? (

    <div className="acciones-editar-contacto">

      <button
        type="button"
        className="boton-cancelar-contacto"
        onClick={() =>
          setEditandoContacto(false)
        }
      >
        Cancelar
      </button>

      <button
  type="button"
  className="boton-guardar-contacto"
  onClick={guardarContacto}
>
  Guardar cambios
</button>

    </div>

  ) : (

    <button
      type="button"
      className="boton-editar-contacto"
      onClick={iniciarEdicionContacto}
    >
      Editar contacto
    </button>

  )}

</div>

  </aside>

)}
      </main>

    </div>
  )
}

export default App