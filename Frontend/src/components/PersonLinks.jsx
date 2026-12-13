import React from 'react'
import { Link } from 'react-router-dom'

// Renders a comma-separated list of Persons, each linking to their theses.
// `to` builds the link for one Person, e.g. (p) => `/view/author/${p._id}`.
const PersonLinks = ({ people, to, empty = 'Unknown' }) => {
  if (!people || people.length === 0) return <>{empty}</>
  return (
    <>
      {people.map((p, i) => (
        <span key={p._id}>
          {i > 0 && ', '}
          <Link to={to(p)} className="text-indigo-700 underline hover:text-indigo-900">
            {p.name}
          </Link>
        </span>
      ))}
    </>
  )
}

export default PersonLinks
