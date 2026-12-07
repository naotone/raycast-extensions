import { Action, ActionPanel, Form, Toast, showToast, useNavigation } from "@raycast/api";
import { useForm, FormValidation } from "@raycast/utils";

import { getErrorMessage } from "../helpers/errors";
import { getProjectIcon } from "../helpers/projects";
import useProjects from "../hooks/useProjects";
import { useWorkspaceSetting } from "../hooks/useWorkspaceSetting";

import { useWorkspace } from "./WorkspaceContext";

export type CreateMilestoneValues = {
  projectId: string;
  name: string;
  description: string;
  targetDate: Date | null;
};

export default function CreateMilestoneForm({ projectId }: { projectId?: string }) {
  const session = useWorkspace();
  const { linearClient } = session;
  const { pop } = useNavigation();
  const [preferredProject, setPreferredProject] = useWorkspaceSetting("create-milestone-project", "");

  const { projects, isLoadingProjects } = useProjects();

  const { handleSubmit, itemProps, focus, reset } = useForm<CreateMilestoneValues>({
    async onSubmit(values) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Creating Milestone" });

      try {
        const { success } = await linearClient.createProjectMilestone({
          projectId: values.projectId,
          name: values.name,
          description: values.description,
          ...(values.targetDate ? { targetDate: values.targetDate } : {}),
        });

        if (success) {
          if (!projectId) setPreferredProject(values.projectId);
          toast.style = Toast.Style.Success;
          toast.title = `Created Milestone`;

          reset({
            projectId: "",
            name: "",
            description: "",
            targetDate: null,
          });
          focus("projectId");

          pop();
        }
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to create milestone";
        toast.message = getErrorMessage(error);
      }
    },
    validation: {
      projectId: FormValidation.Required,
      name: FormValidation.Required,
    },
    initialValues: {
      projectId: projectId ?? preferredProject,
      name: "",
      description: "",
      targetDate: null,
    },
  });

  return (
    <Form
      isLoading={isLoadingProjects}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Milestone" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Project" {...itemProps.projectId}>
        {projects?.map((project) => (
          <Form.Dropdown.Item value={project.id} key={project.id} title={project.name} icon={getProjectIcon(project)} />
        ))}
      </Form.Dropdown>

      <Form.Separator />

      <Form.TextField title="Name" placeholder="Milestone name" {...itemProps.name} />

      <Form.TextArea
        title="Description"
        placeholder="Add some details (supports Markdown, e.g. **bold**)"
        {...itemProps.description}
      />

      <Form.Separator />

      <Form.DatePicker title="Target Date" type={Form.DatePicker.Type.Date} {...itemProps.targetDate} />
    </Form>
  );
}
