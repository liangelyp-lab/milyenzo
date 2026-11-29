# milyenzo_ lab

Editor de vasos personalizados con vistas 3D y desplegada, galería de motivos
y un carrito que prepara una ficha y un mensaje para Instagram.

## Vercel

Importá este repositorio desde **Add New → Project** con el preset **Other**.
El archivo `vercel.json` indica cómo generar y servir el editor. La compilación
usa Node.js sin paquetes externos ni variables de entorno.

## Desarrollo local

Ejecutá `node build.mjs` y abrí `dist/index.html` en un navegador con WebGL.
Editá `index.template` para la estructura, `editor.css` para los estilos y
`app.js`, `model.js` y `cart.js` para el comportamiento. La galería está en
`data.js` y la tipografía en `Mylienzo-Manuscrita.ttf`.

El carrito y los diseños se guardan en el navegador. La versión publicada
tiene su propio almacenamiento, separado del archivo local. Para llevar un
diseño de una versión a otra, exportá e importá el proyecto desde **Archivos
del diseño**. El taller recibe el pedido cuando el cliente envía el mensaje
y la ficha por Instagram.
