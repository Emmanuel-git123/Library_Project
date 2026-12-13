import React, { useEffect, useState } from "react";
import 'react-pdf/dist/Page/AnnotationLayer.css';
import { useParams } from "react-router-dom";
import { Document, Page, pdfjs } from "react-pdf";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { apiFetch } from '@/lib/api';
import { authorNames } from '@/lib/people';
// The pdf.js worker ships with the app (Vite bundles it from react-pdf's own
// pdfjs-dist), so the reader works on networks that block unpkg.com and the
// worker's version always matches the library's.
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
const PDFViewer = () => {
  const { id } = useParams();
  const [fileUrl, setFileUrl] = useState(null);
  const [numPages, setNumPages] = useState(null);
  const [name,setName] = useState("");
  const [error,setError] = useState("");
  useEffect(() => {
    // Public: no login. The API answers 404 for a draft, 403 without consent,
    // and otherwise a link that expires in 10 minutes.
    const fetchPdf = async () => {
      try {
        const res = await apiFetch(`/api/thesis/pdf/${id}`);
        if (res.status === 403) return setError("The author has not allowed the public to read this thesis.");
        if (res.status === 404) return setError("This thesis was not found.");
        if (!res.ok) throw new Error("Failed to load");
        const data = await res.json();
        setFileUrl(data.url);
      } catch (err) {
        console.error(err);
        setError("Couldn't load the thesis. Please try again.");
      }
    };
    fetchPdf();
  }, [id]);

  useEffect(()=>{
    const fetchName=async()=>{
      try {
        const res=await apiFetch(`/api/thesis/${id}`)
        const data=await res.json();

        if(res.ok){
          setName(authorNames(data.thesis));
        }
      } catch (error) {
        console.error(error);
      }
    }
    fetchName();
  },[id]);

  const onDocumentLoadSuccess = ({ numPages }) => {
    setNumPages(numPages);
  };
  const handleContextMenu = (e) => {
    e.preventDefault();
  };

  return (
    <div onContextMenu={handleContextMenu} className="select-none bg-gray-400 p-5 flex flex-col items-center">
      {error && <div className="bg-white text-gray-700 p-4 rounded">{error}</div>}
      {fileUrl && <Document file={fileUrl} onLoadSuccess={onDocumentLoadSuccess} loading={<div>Loading PDF...</div>}>
      {numPages &&Array.from(new Array(numPages),(el,index)=>(
        <div key={index} className="mb-6 flex justify-center">
          <Page scale={1.2} pageNumber={index+1}  renderTextLayer={false} renderAnnotationLayer={true} />
          <div className="text-8xl opacity-60 absolute text-gray-100 z-10 rotate-45 self-center items-center">{name}</div>
        </div>
      ))}
      </Document>}
    </div>
  );
};

export default PDFViewer;