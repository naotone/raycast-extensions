import type { TeamResult } from "./api/getTeams";
import CreateIssueForm, { CreateIssueValues } from "./components/CreateIssueForm";
import { CreateWorkspaceDraft } from "./components/CreateWorkspaceDraft";
import useMe from "./hooks/useMe";
import usePriorities from "./hooks/usePriorities";

function Form({
  draftValues,
  chooseForDraft,
  team,
  resumeDraft,
}: {
  draftValues?: Partial<CreateIssueValues>;
  chooseForDraft?: boolean;
  team?: TeamResult;
  resumeDraft?: boolean;
}) {
  const { priorities, isLoadingPriorities } = usePriorities();
  const { me, isLoadingMe } = useMe();

  return (
    <CreateIssueForm
      isLoading={isLoadingPriorities || isLoadingMe}
      priorities={priorities}
      me={me}
      enableDrafts
      draftValues={draftValues}
      chooseForDraft={chooseForDraft}
      teamId={team?.id}
      initialTeam={team}
      resumeDraft={resumeDraft}
    />
  );
}

export default function Command({ draftValues }: { draftValues?: CreateIssueValues }) {
  return (
    <CreateWorkspaceDraft kind="issue" draftValues={draftValues}>
      {(draftValues, chooseForDraft, team, resumeDraft) => (
        <Form draftValues={draftValues} chooseForDraft={chooseForDraft} team={team} resumeDraft={resumeDraft} />
      )}
    </CreateWorkspaceDraft>
  );
}
