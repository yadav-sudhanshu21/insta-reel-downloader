import React from 'react';

export default function AdsterraBanner({ adKey, width, height, scriptSrc }) {
  const srcDoc = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; display: flex; justify-content: center; align-items: center; }
    </style>
  </head>
  <body>
    <script>
      atOptions = {
        'key' : '${adKey}',
        'format' : 'iframe',
        'height' : ${height},
        'width' : ${width},
        'params' : {}
      };
    </script>
    <script data-cfasync="false" src="${scriptSrc}"></script>
  </body>
</html>`;

  return (
    <div
      className="overflow-hidden rounded-xl flex items-center justify-center"
      style={{ width: `${width}px`, height: `${height}px`, maxWidth: '100%' }}
    >
      <iframe
        title={`ad-banner-${adKey}`}
        srcDoc={srcDoc}
        loading="lazy"
        width={width}
        height={height}
        scrolling="no"
        frameBorder="0"
        style={{ border: 'none', overflow: 'hidden', width: `${width}px`, height: `${height}px` }}
      />
    </div>
  );
}