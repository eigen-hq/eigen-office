import { Navigate, useLocation } from 'react-router';

/** An area's files at their old address, with what it asked for: the file open there (`?datei=`). */
export function OldAreaFiles() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: '..', search }} relative="path" replace />;
}
