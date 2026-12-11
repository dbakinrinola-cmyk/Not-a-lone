export async function downloadPdfFromApi(
  endpointUrl: string,
  filename = 'Not_Alone_-_Adebayo_Akinrinola.pdf'
): Promise<void> {
  const response = await fetch(endpointUrl, {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
  });

  if (!response.ok) {
    let errorMessage = `Download failed (HTTP ${response.status}).`;
    try {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = (await response.json()) as { error?: string };
        if (data.error) errorMessage = data.error;
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(errorMessage);
  }

  const buffer = await response.arrayBuffer();
  const headerBytes = new Uint8Array(buffer.slice(0, 5));
  const headerStr = String.fromCharCode(...headerBytes);

  if (headerStr !== '%PDF-') {
    throw new Error('The server did not return a valid PDF document. Please try again.');
  }

  const pdfBlob = new Blob([buffer], { type: 'application/pdf' });
  const blobUrl = URL.createObjectURL(pdfBlob);

  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 15000);
}
