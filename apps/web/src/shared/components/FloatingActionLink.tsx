import type { RefObject } from 'react';
import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import FloatingAction from './FloatingAction';

interface FloatingActionLinkProps {
  anchorRef: RefObject<HTMLAnchorElement | null>;
  label: string;
  to: string;
  state?: unknown;
}

function FloatingActionLink({ anchorRef, label, to, state }: FloatingActionLinkProps) {
  return (
    <FloatingAction anchorRef={anchorRef}>
      <Link className="btn btn-primary floating-action-trigger" aria-label={label} to={to} state={state}>
        <Plus aria-hidden="true" />
      </Link>
    </FloatingAction>
  );
}

export default FloatingActionLink;
