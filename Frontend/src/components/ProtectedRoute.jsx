import { Navigate } from "react-router-dom";
import { useSession } from "@/lib/session";

const ProtectedRoute = ({ children }) => {
  const { admin, loading } = useSession();
  if (loading) return null;
  if (!admin) return <Navigate to="/login" replace />;
  return children;
};

export default ProtectedRoute;
