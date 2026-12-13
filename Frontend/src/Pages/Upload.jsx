import React, { useState } from 'react'
import { useEffect } from 'react';
import { Toaster, toast } from 'react-hot-toast';
import { Navigate,useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@chakra-ui/react'
import { Field, Input, NativeSelect, Box } from "@chakra-ui/react"
import { Button1 } from '@/components/Button1';
import { FormControlLabel, Switch } from '@mui/material';
import { apiFetch } from '@/lib/api';
// A scrollable list of Persons with a checkbox each.
const PersonCheckboxes = ({ people, selected, onChange }) => (
    <div className="border p-2 max-h-40 overflow-y-auto">
        {people.map((p) => (
            <label key={p._id} className="flex items-center gap-2">
                <input type="checkbox" checked={selected.includes(p._id)}
                    onChange={(e) => {
                        onChange((prev) => e.target.checked ? [...prev, p._id] : prev.filter((id) => id !== p._id));
                    }}
                />
                {p.name}{p.rollNumber ? ` (${p.rollNumber})` : ''}
            </label>
        ))}
    </div>
)

// Shown under a field the PDF extraction couldn't fill, so the Admin checks it.
const Missing = ({ show, children = "Not found in the PDF. Please fill this in." }) =>
    show ? <p className="text-sm text-red-600 mb-1">{children}</p> : null;

// Red outline on inputs the extraction left empty.
const missingClass = (show) => (show ? ' border-red-500 border-2' : '');

const Upload = () => {
    const [title, setTitle] = useState("");
    const [abstract, setAbstract] = useState("");
    // Every Person can be picked as an Author or a Supervisor: the role is
    // said per thesis, not stored on the Person (ADR 0001).
    const [people, setPeople] = useState([]);
    const [authorIds, setAuthorIds] = useState([]);
    const [supervisorIds, setSupervisorIds] = useState([]);
    const [departments, setDepartments] = useState([]);//all depts data
    const [dept, setDept] = useState("");//selected depts id
    const [subj, setSubj] = useState("");//selected subjs id
    const [degree, setDegree] = useState("");
    const [pdfFile, setPdfFile] = useState(null);
    const [keywords, setKeywords] = useState("");
    const [year, setYear] = useState("");

    const [newAuthor, setNewAuthor] = useState(false);
    const [authorName, setAuthorName] = useState("");
    // const [authorEmail, setAuthorEmail] = useState("");
    const [authorDept, setAuthorDept] = useState("");
    const [authorRollNumber, setAuthorRollNumber] = useState("");

    const [newSupervisor, setNewSupervisor] = useState(false);
    const [supervisorName, setSupervisorName] = useState("");
    // const [supervisorEmail, setSupervisorEmail] = useState("");
    const [supervisorDept, setSupervisorDept] = useState("");

    const [consent,setConsent] = useState(false);

    // What extraction found but couldn't fill in by itself (ticket 09).
    const [missing, setMissing] = useState([]);
    const [found, setFound] = useState({});
    const isMissing = (field) => missing.includes(field);

    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();
    const location=useLocation();

    useEffect(() => {
        if (!location.state?.extractedMeta || !location.state?.pdfFile) {
            toast.error("No extracted data found");
            navigate("/view/upload", { replace: true });
        }
    }, [location, navigate]);

    useEffect(() => {

        const fetchDepts = async () => {
            try {
                const res = await apiFetch("/api/depts")
                const deptData = await res.json();
                if (res.ok) {
                    setDepartments(deptData.departments);
                }
                else {
                    toast.error(deptData.message || "Failed to fetch departments");
                }
            } catch (error) {
                console.error('Error fetching depts:', error);
                toast.error('Error fetching depts');
            }
        }
        const fetchPeople = async () => {
            try {
                const res = await apiFetch("/api/people")
                const data = await res.json();
                if (res.ok) {
                    setPeople(data.people);
                }
                else {
                    toast.error(data.message || "Failed to fetch people");
                }
            } catch (error) {
                console.error('Error fetching people:', error);
                toast.error('Error fetching people');
            }
        }
        fetchDepts();
        fetchPeople();
    }, [])

    useEffect(() => {
        if (location.state) {
            const { extractedMeta, pdfFile } = location.state;
            const fields = extractedMeta?.fields || {};
            const suggestions = extractedMeta?.suggestions || {};
            setTitle(fields.title || "");
            setAbstract(fields.abstract || "");
            setKeywords(Array.isArray(fields.keywords)? fields.keywords.join(", "): "");
            setYear(fields.year || "");
            setDegree(fields.degreeType || "");
            setDept(fields.departmentId || "");
            // Suggested Persons start ticked; the Admin confirms or unticks them.
            setAuthorIds(suggestions.authors || []);
            setSupervisorIds(suggestions.supervisors || []);
            // Pre-fill "Add a new author" with what the title page says.
            setAuthorName(fields.author?.name || "");
            setAuthorRollNumber(fields.author?.rollNumber || "");
            setAuthorDept(fields.departmentId || "");
            setSupervisorDept(fields.departmentId || "");
            setMissing(extractedMeta?.missing || []);
            setFound({
                author: fields.author,
                authorMatched: (suggestions.authors || []).length > 0,
                supervisors: fields.supervisors || [],
                supervisorsMatched: (suggestions.supervisors || []).length,
                departmentName: fields.departmentName,
                degreeText: fields.degreeText,
            });
            setPdfFile(pdfFile || null);
        }
    }, [location.state]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        const token = localStorage.getItem("token");
        setLoading(true);

        if (authorIds.length === 0 || !dept || !degree) {
            setLoading(false);
            toast.error("Please pick at least one Author and fill all required fields");
            return;
        }

        if (!pdfFile) {
            setLoading(false);
            toast.error("PDF file missing. Please re-upload.");
            return;
        }

        const extractedYear = Number(year);
        const formData = new FormData();
        formData.append("title", title);
        formData.append("abstract", abstract);
        formData.append("authors", JSON.stringify(authorIds));
        formData.append("supervisors", JSON.stringify(supervisorIds));
        formData.append("departmentId", dept);
        formData.append("degreeType", degree);
        formData.append("pdf", pdfFile);
        formData.append("keywords", JSON.stringify(keywords.split(",").map(k => k.trim())));
        formData.append("year", extractedYear);
        formData.append("consent", consent);

        try {
            const res = await apiFetch('/api/thesis/create', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                },
                body: formData,
            });
            if (res.ok) {
                toast.success('Thesis created successfully!');
                setTimeout(() => {
                    navigate("/");
                }, 1000);
            }
            else {
                const data = await res.json();
                toast.error(data.message || 'Failed to create thesis');
                setLoading(false);
            }
        } catch (error) {
            console.error(error);
            toast.error('Server error');
            setLoading(false);
        }
    }

    const handleDeptChange = (e) => {
        const deptId = e.target.value;
        setDept(deptId);
    }

    const handleNewAuthor = async (e) => {
        e.preventDefault();
        const token = localStorage.getItem("token");
        if (!authorName || !authorDept) {
            toast.error("Please fill all required fields");
            return;
        }
        try {
            const data = await apiFetch("/api/people", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ name: authorName, departmentId: authorDept, rollNumber: authorRollNumber || undefined })
            })
            const res = await data.json();
            if (data.ok) {
                toast.success("Author created successfully");
                setPeople((prev) => [...prev, res.person]);
                setAuthorIds((prev) => [...prev, res.person._id]);
                setNewAuthor(false);
                setAuthorName("");
                setAuthorDept("");
                setAuthorRollNumber("");
            }
            else {
                toast.error(res.message);
            }
        } catch (error) {
            console.error('Error creating a new author:', error);
            toast.error('Error creating author');
        }
    }
    const handleNewSupervisor = async (e) => {
        e.preventDefault();
        const token = localStorage.getItem("token");

        if (!supervisorName || !supervisorDept) {
            toast.error("Please fill all required fields");
            return;
        }

        try {
            const data = await apiFetch("/api/people", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    name: supervisorName,
                    departmentId: supervisorDept
                })
            });

            const res = await data.json();

            if (data.ok) {
                toast.success("Supervisor created successfully");
                setPeople((prev) => [...prev, res.person]);
                setSupervisorIds((prev) => [...prev, res.person._id]);
                setNewSupervisor(false);
                setSupervisorName("");
                setSupervisorDept("");
            } else {
                toast.error(res.message);
            }

        } catch (error) {
            console.error("Error creating supervisor:", error);
            toast.error("Error creating supervisor");
        }
    }
    const handleChange=async()=>{
        setConsent((t)=>!t);
    }
    return (
        <Box maxW="3xl" mx="auto" className='py-4 px-8 border'>
            {newAuthor && 
            <div className='fixed z-50 flex flex-col bg-amber-100 p-4 gap-2 w-fit '>
                <div className='flex flex-col p-3 w-lg gap-2'>
                    <label>Name:</label>
                    <input value={authorName} onChange={(e) => setAuthorName(e.target.value)} type="text" className='border' />
                    <label>Department:</label>
                    <select value={authorDept} onChange={(e) => setAuthorDept(e.target.value)} className="border">
                        <option value="">Select Department</option>
                        {departments.map((d) => (
                            <option key={d._id} value={d._id}>
                                {d.name}
                            </option>
                        ))}
                    </select>
                    <label>Roll Number (students only):</label>
                    <input value={authorRollNumber} onChange={(e) => setAuthorRollNumber(e.target.value)} type="text" className='border' />
                </div>
                <div className=' flex gap-3  flex-row-reverse'>
                    <button onClick={() => {
                        setNewAuthor(false);
                        setAuthorRollNumber("");
                        setAuthorDept("");
                        setAuthorName("");
                    }} className='border px-2 py-1 rounded bg-amber-200 '>Cancel</button>
                    <button onClick={handleNewAuthor} className='border px-2 py-1 rounded bg-amber-200 '>Submit</button>
                </div>
            </div>}
            {newSupervisor && 
            <div className='fixed z-50 flex flex-col bg-amber-100 p-4 gap-2 w-fit '>
                <div className='flex flex-col p-3 w-lg gap-2'>
                    <label>Name:</label>
                    <input value={supervisorName} onChange={(e) => setSupervisorName(e.target.value)} type="text" className='border' />
                    <label>Department:</label>
                    <select value={supervisorDept} onChange={(e) => setSupervisorDept(e.target.value)} className="border">
                        <option value="">Select Department</option>
                        {departments.map((d) => (
                            <option key={d._id} value={d._id}>
                                {d.name}
                            </option>
                        ))}
                    </select>
                </div>
                <div className=' flex gap-3  flex-row-reverse'>
                    <button onClick={() => {
                        setNewSupervisor(false);
                        setSupervisorDept("");
                        setSupervisorName("");
                    }} className='border px-2 py-1 rounded bg-amber-200 '>Cancel</button>
                    <button onClick={handleNewSupervisor} className='border px-2 py-1 rounded bg-amber-200 '>Submit</button>
                </div>
            </div>}
            
            <div className='flex flex-col'>
                <Field.Root className='mb-2'>
                    <Field.Label>Title:</Field.Label>
                    <Missing show={isMissing('title')} />
                    <Input value={title} onChange={(e) => setTitle(e.target.value)} type="text" className={'border' + missingClass(isMissing('title'))} />
                    <Field.Label>Abstract:</Field.Label>
                    <Missing show={isMissing('abstract')} />
                    <textarea value={abstract} onChange={(e) => setAbstract(e.target.value)} rows={6} className={"border w-full" + missingClass(isMissing('abstract'))}/>    
                    <Field.Label>Author(s):</Field.Label>
                    <Missing show={isMissing('author')} />
                    <Missing show={!!found.author && !found.authorMatched}>
                        The PDF names {found.author?.name}{found.author?.rollNumber ? ` (Roll No. ${found.author.rollNumber})` : ''}, who isn't on the list yet. Add them with "+ Add a new author".
                    </Missing>
                    <div className="flex flex-wrap gap-2 mb-1">
                        <button
                            type="button"
                            onClick={() => setNewAuthor(true)}
                            className="text-sm border border-amber-500 text-amber-700 px-2 py-1 rounded hover:bg-amber-50"
                        >
                            + Add a new author
                        </button>
                    </div>
                    <PersonCheckboxes people={people} selected={authorIds} onChange={setAuthorIds} />
                    <Field.Label>Supervisor(s):</Field.Label>
                    <Missing show={isMissing('supervisors')} />
                    <Missing show={found.supervisors?.length > found.supervisorsMatched}>
                        The PDF names {found.supervisors?.map((s) => s.name).join(', ')}. Tick the ones on the list, and add any who aren't.
                    </Missing>
                    <div className="flex flex-wrap gap-2 mb-1">
                        <button
                            type="button"
                            onClick={() => setNewSupervisor(true)}
                            className="text-sm border border-amber-500 text-amber-700 px-2 py-1 rounded hover:bg-amber-50"
                        >
                            + Add a new supervisor
                        </button>
                    </div>
                    <PersonCheckboxes people={people} selected={supervisorIds} onChange={setSupervisorIds} />
                    <Field.Label>Department:</Field.Label>
                    <Missing show={isMissing('departmentId')}>
                        {found.departmentName ? `The PDF says "${found.departmentName}", which matches no department. Please pick one.` : undefined}
                    </Missing>
                    <NativeSelect.Root value={dept} onChange={handleDeptChange} className={"border" + missingClass(isMissing('departmentId'))}>
                        <NativeSelect.Field>
                        <option value="">Select Department</option>
                        {departments.map((d) => (
                            <option key={d._id} value={d._id}>
                                {d.name} 
                            </option>
                        ))}
                        </NativeSelect.Field>
                        <NativeSelect.Indicator/>
                    </NativeSelect.Root>
                    <div>
                        <label>Degree Type:</label>
                        <Missing show={isMissing('degreeType')}>
                            {found.degreeText ? `The PDF says "${found.degreeText}". Please pick the matching degree.` : undefined}
                        </Missing>
                        <div>
                            {['Btech', 'MA', 'MSc','MTech','MTech by Research','PhD'].map((deg) => (
                                <div key={deg}>
                                    <input type="radio" defaultChecked value={deg} onChange={(e) => setDegree(e.target.value)} checked={degree === deg} id={deg} className='checkbox checkbox-sm text-black' />
                                    <label>{deg}</label>
                                </div>
                            ))}
                        </div>

                    </div>
                    {pdfFile && (
                        <p className="text-sm text-gray-600">
                            Uploaded PDF: <strong>{pdfFile.name}</strong>
                        </p>
                    )}
                    <label>Keywords:</label>
                    <Missing show={isMissing('keywords')} />
                    <input value={keywords} onChange={(e) => setKeywords(e.target.value)} type="text" className={'border w-full' + missingClass(isMissing('keywords'))} />
                    <label>Year:</label>
                    <Missing show={isMissing('year')} />
                    <input value={year} onChange={(e) => setYear(e.target.value)} type="number" placeholder="Enter year" className={"border" + missingClass(isMissing('year'))}/>
                </Field.Root>
                <FormControlLabel control={<Switch checked={consent} onChange={handleChange} />} label="The Author has given Public Access Consent (the public may read the full text)" />
            </div>
            <Button colorPalette="cyan" loading={loading} loadingText="Saving..." onClick={handleSubmit} className='bg-gray-200 my-4 text-gray-700 px-3 py-1 text-sm rounded border hover:bg-gray-300'>Submit</Button>
        </Box>
    )
}

export default Upload