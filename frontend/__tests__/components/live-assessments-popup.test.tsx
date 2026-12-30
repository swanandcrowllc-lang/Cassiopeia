import { describe, it, expect, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { LiveAssessmentsPopup } from '@/components/live-assessments-popup';
import { useLiveAssessmentsStore } from '@/lib/stores/live-assessments-store';

const store = () => useLiveAssessmentsStore.getState();

describe('LiveAssessmentsPopup', () => {
  beforeEach(() => {
    useLiveAssessmentsStore.setState({ byId: new Map(), viewingId: null });
    store().register('a', 'First');
  });

  it('hides the card of the assessment on screen, and brings it back after', () => {
    store().setViewing('a');
    const { container } = render(<LiveAssessmentsPopup />);
    expect(container).toBeEmptyDOMElement();
    act(() => store().setViewing(null));
    expect(screen.getByText('First')).toBeInTheDocument();
  });

  it('still shows other running assessments', () => {
    store().register('b', 'Second');
    store().setViewing('a');
    render(<LiveAssessmentsPopup />);
    expect(screen.getByText('Second')).toBeInTheDocument();
    expect(screen.queryByText('First')).not.toBeInTheDocument();
    expect(screen.getByText(/1 assessment$/)).toBeInTheDocument();
  });
});
