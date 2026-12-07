import CreateProjectForm, { CreateProjectValues } from "./components/CreateProjectForm";
import { CreateWorkspaceDraft } from "./components/CreateWorkspaceDraft";

export default function Command({ draftValues }: { draftValues?: CreateProjectValues }) {
  return (
    <CreateWorkspaceDraft kind="project" draftValues={draftValues}>
      {(draftValues, chooseForDraft, team, resumeDraft) => (
        <CreateProjectForm
          draftValues={draftValues}
          chooseForDraft={chooseForDraft}
          teamId={team?.id}
          resumeDraft={resumeDraft}
        />
      )}
    </CreateWorkspaceDraft>
  );
}
