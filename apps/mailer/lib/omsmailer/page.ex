defmodule Omsmailer.Page do
  import Bamboo.Email

  defp autocomplete_template(template) do
    if String.ends_with?(template, ".html") do
      template
    else
      template <> ".html"
    end
  end

  @required_fields ["template", "parameters", "to", "subject"]

  # Checks the fields of a request before anything is rendered or sent. Empty or
  # missing recipients and subjects are checked by create_mails/3.
  def check_request(body) do
    missing = Enum.reject(@required_fields, &Map.has_key?(body, &1))

    cond do
      missing != [] ->
        {:error, :unprocessable_entity, "Missing field(s): " <> Enum.join(missing, ", ")}

      not (is_binary(body["template"]) and body["template"] != "") ->
        {:error, :unprocessable_entity, "Template must be a non-empty string"}

      body["parameters"] == [] ->
        # Rendering no bodies would send the mails without text.
        {:error, :unprocessable_entity, "Parameters must not be an empty list"}

      not valid_parameters?(body["parameters"]) ->
        {:error, :unprocessable_entity, "Parameters must be an object or a list of objects"}

      true ->
        check_envelope(body)
    end
  end

  # The fields that are a text, and those that are an address or a list of addresses.
  @text_fields ["subject", "from", "reply_to"]
  @address_fields ["to", "cc", "bcc"]

  # Bamboo raises on an address that is not a text, and a mail with such a subject or
  # reply-to address fails only when it is delivered, after the request was answered.
  defp check_envelope(body) do
    cond do
      field = Enum.find(@text_fields, &(not text?(body[&1]))) ->
        {:error, :unprocessable_entity, String.capitalize(field) <> " must be a string"}

      field = Enum.find(@address_fields, &(not addresses?(body[&1]))) ->
        {:error, :unprocessable_entity, String.capitalize(field) <> " must be an address or a list of addresses"}

      true ->
        :ok
    end
  end

  defp text?(value), do: is_nil(value) or is_binary(value)

  defp addresses?(value) when is_list(value), do: Enum.all?(value, &text?/1)
  defp addresses?(value), do: text?(value)

  defp valid_parameters?(parameters) when is_list(parameters), do: Enum.all?(parameters, &is_map/1)
  defp valid_parameters?(parameters), do: is_map(parameters)

  # Renders either a list of templates or a single template
  def render_template(template, [cur_params | parameters]) do
    with {:ok, content} <- render_template(template, cur_params),
         {:ok, remaining_list} <- render_template(template, parameters) do
      {:ok, [content] ++ remaining_list}
    end
  end
  def render_template(_template, []) do
    {:ok, []}
  end
  def render_template(template, parameters) do
    template = autocomplete_template(template)
    try do
      content = Phoenix.View.render_to_string(OmsmailerWeb.PageView, template, parameters: parameters)
      {:ok, content}
    rescue
      e in KeyError -> {:error, :unprocessable_entity, "Missing key " <> Kernel.inspect(e.key)}  # Missing key in template, caused by Map.fetch!
      e in Phoenix.Template.UndefinedError -> {:error, :not_found, "Template " <> template <> " not found, available are: " <> Kernel.inspect(e.available)}
      # A value the template needs is missing or has the wrong type: nil in the subject
      # line (ArgumentError), nil where it loops over a list, an object where it prints
      # text (Protocol.UndefinedError), a number as the text of the mail, or a text or
      # number where it reads the fields of an object (the others). The message leaves out the value, which
      # can hold personal data.
      e in [ArgumentError, BadMapError, FunctionClauseError, Protocol.UndefinedError, UndefinedFunctionError] ->
        {:error, :unprocessable_entity, "Could not render " <> template <> ": a parameter is missing or has the wrong type (" <> Kernel.inspect(e.__struct__) <> ")"}
    end
  end

  # Delivers a list of mails (or a single mail). Bamboo 2 returns errors instead of
  # raising them, so every mail is checked first: if any has an empty sender,
  # recipient, cc or bcc address, nothing is sent and the request fails with 422.
  def deliver_all_mails(mails) do
    mails = List.wrap(mails)

    if Enum.any?(mails, &missing_address?/1) do
      {:error, :unprocessable_entity, "Sender and recipient addresses must not be empty"}
    else
      deliver_each(mails)
    end
  end

  defp missing_address?(mail) do
    blank_address?(mail.from) or blank_address?(mail.to) or
      Enum.any?(List.wrap(mail.cc), &blank_address?/1) or
      Enum.any?(List.wrap(mail.bcc), &blank_address?/1)
  end

  defp blank_address?(nil), do: true
  defp blank_address?(""), do: true
  defp blank_address?({_name, address}), do: blank_address?(address)
  defp blank_address?(_address), do: false

  defp deliver_each([]), do: :ok
  defp deliver_each([mail | mails]) do
    case Omsmailer.Mailer.deliver_later(mail) do
      {:ok, _email} -> deliver_each(mails)
      {:error, error} -> {:error, :unprocessable_entity, delivery_error_message(error)}
    end
  end

  defp delivery_error_message(%{__exception__: true} = error), do: Exception.message(error)
  defp delivery_error_message(error), do: inspect(error)

  # Creates mails and sets recipient and subjectheaders
  # First define a cathing function to catch nil address and to
  def create_mails(_from, to, _subject) when is_nil(to) or (is_binary(to) and byte_size(to) == 0) or (is_list(to) and length(to) == 0), do: {:error, :unprocessable_entity, "Missing to address"}
  def create_mails(_from, _to, subject) when is_nil(subject) or byte_size(subject) == 0, do: {:error, :unprocessable_entity, "Missing subject"}
  def create_mails(from, to, subject), do: {:ok, create_mails_(from, to, subject)}
  defp create_mails_(from, [first_recipient | recipients], subject), do: [create_mails_(from, first_recipient, subject)] ++ create_mails_(from, recipients, subject)
  defp create_mails_(_from, [], _subject), do: []
  defp create_mails_(from, recipient, subject) do
    new_email(
      to: recipient,
      subject: subject,
      from: from)
  end

  # Sets the body on one or several mails with one or several bodies
  # In case of both content and mail lists, these lists need to have the same length
  def set_body([_cur_mail | mails], [_cur_content | contents]) when length(mails) != length(contents), do: {:error, :unprocessable_entity, "Mismatch in amounts of mails and amounts of template bodies"}
  # Set one pair of body/mail
  def set_body([cur_mail | mails], [cur_content | contents]) do
    with {:ok, cur_result} <- set_body(cur_mail, cur_content),
         {:ok, remaining_results} <- set_body(mails, contents) do
      {:ok, [cur_result] ++ remaining_results}
    end
  end
  def set_body([], []), do: {:ok, []}
  # Sets several mails with the same body
  def set_body([cur_mail | mails], content) do 
    with {:ok, cur_result} <- set_body(cur_mail, content),
         {:ok, remaining_results} <- set_body(mails, content) do
      {:ok, [cur_result] ++ remaining_results}     
    end
  end
  def set_body([], _content), do: {:ok, []}
  # Sets a single mail with a single content
  def set_body(mail, content), do: {:ok, html_body(mail, content)}


  defp set_reply_to_header(mail, reply_to) when is_nil(reply_to) or byte_size(reply_to) == 0, do: mail
  defp set_reply_to_header(mail, reply_to), do: put_header(mail, "Reply-To", reply_to)

  defp set_cc_header(mail, cc_field) when is_nil(cc_field) or (is_binary(cc_field) and byte_size(cc_field) == 0) or (is_list(cc_field) and length(cc_field) == 0), do: mail
  defp set_cc_header(mail, cc_field), do: cc(mail, cc_field)

  defp set_bcc_header(mail, bcc_field) when is_nil(bcc_field) or (is_binary(bcc_field) and byte_size(bcc_field) == 0) or (is_list(bcc_field) and length(bcc_field) == 0), do: mail
  defp set_bcc_header(mail, bcc_field), do: bcc(mail, bcc_field)

  def set_additional_headers([cur_mail | mails], headers) do
    with {:ok, cur_result} <- set_additional_headers(cur_mail, headers),
         {:ok, remaining_results} <- set_additional_headers(mails, headers) do
      {:ok, [cur_result] ++ remaining_results}       
    end
  end
  def set_additional_headers([], _), do: {:ok, []}
  def set_additional_headers(mail, headers) do
    mail = mail
    |> set_reply_to_header(headers["reply_to"])
    |> set_cc_header(headers["cc"])
    |> set_bcc_header(headers["bcc"])

    {:ok, mail}
  end
end
