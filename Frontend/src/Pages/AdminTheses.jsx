import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { jwtDecode } from "jwt-decode";
import { apiFetch } from "@/lib/api";

// Where an Admin publishes their department's theses and records
// Public Access Consent. Drafts are visible here and nowhere public.
const AdminTheses = () => {
  const [theses, setTheses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);

  const token = localStorage.getItem("token");
  const departmentId = (() => {
    try {
      return jwtDecode(token).departmentId;
    } catch {
      return undefined;
    }
  })();
  const auth = { Authorization: `Bearer ${token}` };

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/thesis", { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      // The list also holds other departments' published theses; keep ours.
      setTheses(data.required_thesis.filter((t) => (t.departmentId?._id || t.departmentId) === departmentId));
    } catch (err) {
      console.error(err);
      toast.error("Couldn't load theses");
    } finally {
      setLoading(false);
    }
  }, [token, departmentId]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (id, path, options, done) => {
    setBusy(id);
    try {
      const res = await apiFetch(`/api/thesis/${id}/${path}`, options);
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setTheses((list) => list.map((t) => (t._id === id ? data.thesis : t)));
      toast.success(done);
    } catch (err) {
      toast.error(err.message || "Something went wrong");
    } finally {
      setBusy(null);
    }
  };

  const publish = (t) => act(t._id, "publish", { method: "POST", headers: auth }, "Published");

  const toggleConsent = (t) => {
    const given = !t.consent?.given;
    act(
      t._id,
      "consent",
      {
        method: "PUT",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ given }),
      },
      given ? "Consent recorded" : "Consent withdrawn",
    );
  };

  if (!departmentId) {
    return <div className="p-6 text-gray-700">Only department Admins can manage theses.</div>;
  }
  if (loading) return <div className="p-6 text-gray-600">Loading...</div>;

  return (
    <div className="max-w-5xl mx-auto p-4">
      <h1 className="text-xl font-bold text-gray-800 mb-1">Manage theses</h1>
      <p className="text-sm text-gray-600 mb-4">
        A draft is hidden from the public until you publish it. Record consent only when the Author has
        told you they allow the public to read the full text.
      </p>
      <table className="w-full text-sm border border-gray-300">
        <thead className="bg-gray-100 text-left">
          <tr>
            <th className="p-2">Title</th>
            <th className="p-2">Year</th>
            <th className="p-2">Status</th>
            <th className="p-2">Public Access Consent</th>
          </tr>
        </thead>
        <tbody>
          {theses.length === 0 && (
            <tr>
              <td colSpan={4} className="p-3 text-gray-600">No theses in your department yet.</td>
            </tr>
          )}
          {theses.map((t) => (
            <tr key={t._id} className="border-t border-gray-200">
              <td className="p-2">
                <Link to={`/thesis/${t._id}`} className="text-indigo-700 underline">{t.title}</Link>
              </td>
              <td className="p-2">{t.year}</td>
              <td className="p-2">
                {t.status === "published" ? (
                  <span className="text-green-700">Published</span>
                ) : (
                  <button
                    disabled={busy === t._id}
                    onClick={() => publish(t)}
                    className="px-2 py-1 bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50"
                  >
                    Publish
                  </button>
                )}
              </td>
              <td className="p-2">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(t.consent?.given)}
                    disabled={busy === t._id}
                    onChange={() => toggleConsent(t)}
                  />
                  {t.consent?.given ? "Given" : "Not given"}
                </label>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default AdminTheses;
